import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

// Email configuration - in production, this would come from notification_settings table
// or environment variables via Supabase Edge Functions

export interface EmailPayload {
  to: string[];
  subject: string;
  html: string;
  text?: string;
}

export interface EmailLogEntry {
  triggerEvent: string;
  initiatingUserEmail?: string;
  senderEmail: string;
  recipientEmails: string[];
  subject: string;
  bodyPreview?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  status: 'sent' | 'failed' | 'pending';
  errorMessage?: string;
}

// Get notification settings for the org
export async function getNotificationSettings(): Promise<{
  emailRecipients: string[];
  sendOnNewTicket: boolean;
  sendOnStatusChange: boolean;
  sendOnTicketClosed: boolean;
} | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  if (!profile) return null;

  const { data: settings } = await supabase
    .from('notification_settings')
    .select('setting_value')
    .eq('org_id', profile.org_id)
    .eq('setting_key', 'email_notifications')
    .single();

  if (!settings) {
    // Return defaults
    return {
      emailRecipients: [],
      sendOnNewTicket: true,
      sendOnStatusChange: true,
      sendOnTicketClosed: true,
    };
  }

  const value = settings.setting_value as Record<string, unknown>;
  return {
    emailRecipients: (value.email_recipients as string[]) || [],
    sendOnNewTicket: value.send_on_new_ticket !== false,
    sendOnStatusChange: value.send_on_status_change !== false,
    sendOnTicketClosed: value.send_on_ticket_closed !== false,
  };
}

// Get ops users who have email notifications enabled
export async function getOpsEmailRecipients(): Promise<string[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: profile } = await supabase
    .from('profiles')
    .select('org_id')
    .eq('id', user.id)
    .single();

  if (!profile) return [];

  // Get configured recipients from settings
  const settings = await getNotificationSettings();
  const configuredRecipients = settings?.emailRecipients || [];

  // Get ops/admin users with notifications enabled as fallback
  const { data: opsUsers } = await supabase
    .from('profiles')
    .select('email')
    .eq('org_id', profile.org_id)
    .in('role', ['admin', 'ops'])
    .eq('email_notifications_enabled', true);

  const opsEmails = opsUsers?.map(u => u.email) || [];

  // Combine and deduplicate
  return [...new Set([...configuredRecipients, ...opsEmails])];
}

// Log email attempt to database
async function logEmail(entry: EmailLogEntry): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabase
      .from('profiles')
      .select('org_id')
      .eq('id', user.id)
      .single();

    if (!profile) return;

    await supabase.from('email_logs').insert({
      org_id: profile.org_id,
      trigger_event: entry.triggerEvent,
      initiating_user_id: user.id,
      initiating_user_email: entry.initiatingUserEmail,
      sender_email: entry.senderEmail,
      recipient_emails: entry.recipientEmails,
      subject: entry.subject,
      body_preview: entry.bodyPreview?.substring(0, 500),
      related_entity_type: entry.relatedEntityType,
      related_entity_id: entry.relatedEntityId,
      status: entry.status,
      error_message: entry.errorMessage,
    });
  } catch (err) {
    console.error('Failed to log email:', err);
  }
}

// Send email via Supabase Edge Function
// In production, you would deploy an Edge Function that calls Resend API
export async function sendEmail(
  payload: EmailPayload,
  context: {
    triggerEvent: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  const userEmail = user?.email || 'system@operations.local';

  try {
    // Call Supabase Edge Function to send email
    const { data, error } = await supabase.functions.invoke('send-email', {
      body: {
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      },
    });

    if (error) throw error;

    // Log successful send
    await logEmail({
      triggerEvent: context.triggerEvent,
      initiatingUserEmail: userEmail,
      senderEmail: 'notifications@operations.local', // Would be configured
      recipientEmails: payload.to,
      subject: payload.subject,
      bodyPreview: payload.text || payload.html,
      relatedEntityType: context.relatedEntityType,
      relatedEntityId: context.relatedEntityId,
      status: 'sent',
    });

    return { success: true };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';

    // Log failed send
    await logEmail({
      triggerEvent: context.triggerEvent,
      initiatingUserEmail: userEmail,
      senderEmail: 'notifications@operations.local',
      recipientEmails: payload.to,
      subject: payload.subject,
      bodyPreview: payload.text || payload.html,
      relatedEntityType: context.relatedEntityType,
      relatedEntityId: context.relatedEntityId,
      status: 'failed',
      errorMessage,
    });

    console.error('Email send failed:', err);
    return { success: false, error: errorMessage };
  }
}

// Email templates
export function generateNewTicketEmail(ticket: {
  id: string;
  propertyCode: string;
  propertyAddress: string;
  unit: string;
  issueType: string;
  isStarredIssue: boolean;
  reporterName: string;
  description: string;
  bestTimeForRepairs: string;
}, initiatingUser: string): EmailPayload {
  const priorityTag = ticket.isStarredIssue ? '🔴 [URGENT]' : '';

  return {
    to: [], // Will be filled by caller
    subject: `${priorityTag} New Maintenance Request - ${ticket.propertyCode} Unit ${ticket.unit}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a1a2e;">New Maintenance Request</h2>
        ${ticket.isStarredIssue ? '<p style="color: #dc2626; font-weight: bold;">⚠️ This is a priority issue requiring immediate attention.</p>' : ''}

        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Property:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.propertyCode} - ${ticket.propertyAddress}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Unit:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.unit}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Issue Type:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.issueType}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Reporter:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.reporterName}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Best Time:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.bestTimeForRepairs}</td>
          </tr>
        </table>

        <h3 style="color: #374151;">Description:</h3>
        <p style="background: #f3f4f6; padding: 15px; border-radius: 8px;">${ticket.description}</p>

        <p style="color: #6b7280; font-size: 12px; margin-top: 30px;">
          Submitted by: ${initiatingUser}<br>
          Ticket ID: ${ticket.id}
        </p>
      </div>
    `,
    text: `
New Maintenance Request
${ticket.isStarredIssue ? '⚠️ PRIORITY ISSUE' : ''}

Property: ${ticket.propertyCode} - ${ticket.propertyAddress}
Unit: ${ticket.unit}
Issue Type: ${ticket.issueType}
Reporter: ${ticket.reporterName}
Best Time: ${ticket.bestTimeForRepairs}

Description:
${ticket.description}

Submitted by: ${initiatingUser}
Ticket ID: ${ticket.id}
    `.trim(),
  };
}

export function generateStatusChangeEmail(ticket: {
  id: string;
  propertyCode: string;
  unit: string;
  issueType: string;
  oldStatus: string;
  newStatus: string;
  assignedTo?: string;
}, initiatingUser: string): EmailPayload {
  const statusColors: Record<string, string> = {
    open: '#f59e0b',
    in_progress: '#3b82f6',
    closed: '#10b981',
  };

  return {
    to: [],
    subject: `Ticket Status Updated - ${ticket.propertyCode} Unit ${ticket.unit}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1a1a2e;">Ticket Status Update</h2>

        <p>
          Status changed from
          <span style="color: ${statusColors[ticket.oldStatus] || '#666'}; font-weight: bold;">${ticket.oldStatus.replace('_', ' ').toUpperCase()}</span>
          to
          <span style="color: ${statusColors[ticket.newStatus] || '#666'}; font-weight: bold;">${ticket.newStatus.replace('_', ' ').toUpperCase()}</span>
        </p>

        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Property:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.propertyCode}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Unit:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.unit}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Issue Type:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.issueType}</td>
          </tr>
          ${ticket.assignedTo ? `
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Assigned To:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.assignedTo}</td>
          </tr>
          ` : ''}
        </table>

        <p style="color: #6b7280; font-size: 12px; margin-top: 30px;">
          Updated by: ${initiatingUser}<br>
          Ticket ID: ${ticket.id}
        </p>
      </div>
    `,
    text: `
Ticket Status Update

Status changed from ${ticket.oldStatus.toUpperCase()} to ${ticket.newStatus.toUpperCase()}

Property: ${ticket.propertyCode}
Unit: ${ticket.unit}
Issue Type: ${ticket.issueType}
${ticket.assignedTo ? `Assigned To: ${ticket.assignedTo}` : ''}

Updated by: ${initiatingUser}
Ticket ID: ${ticket.id}
    `.trim(),
  };
}

export function generateTicketClosedEmail(ticket: {
  id: string;
  propertyCode: string;
  unit: string;
  issueType: string;
  workDone: string;
  timeSpent: string;
  assignedTo: string;
}, initiatingUser: string): EmailPayload {
  return {
    to: [],
    subject: `Ticket Closed - ${ticket.propertyCode} Unit ${ticket.unit}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #10b981;">✓ Ticket Completed</h2>

        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Property:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.propertyCode}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Unit:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.unit}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Issue Type:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.issueType}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Completed By:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.assignedTo}</td>
          </tr>
          <tr>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: bold;">Time Spent:</td>
            <td style="padding: 8px; border-bottom: 1px solid #e5e7eb;">${ticket.timeSpent}</td>
          </tr>
        </table>

        <h3 style="color: #374151;">Work Completed:</h3>
        <p style="background: #f3f4f6; padding: 15px; border-radius: 8px;">${ticket.workDone}</p>

        <p style="color: #6b7280; font-size: 12px; margin-top: 30px;">
          Closed by: ${initiatingUser}<br>
          Ticket ID: ${ticket.id}
        </p>
      </div>
    `,
    text: `
Ticket Completed ✓

Property: ${ticket.propertyCode}
Unit: ${ticket.unit}
Issue Type: ${ticket.issueType}
Completed By: ${ticket.assignedTo}
Time Spent: ${ticket.timeSpent}

Work Completed:
${ticket.workDone}

Closed by: ${initiatingUser}
Ticket ID: ${ticket.id}
    `.trim(),
  };
}

// High-level notification functions
export async function notifyNewTicket(ticket: {
  id: string;
  propertyCode: string;
  propertyAddress: string;
  unit: string;
  issueType: string;
  isStarredIssue: boolean;
  reporterName: string;
  description: string;
  bestTimeForRepairs: string;
}): Promise<void> {
  const settings = await getNotificationSettings();
  if (!settings?.sendOnNewTicket) return;

  const recipients = await getOpsEmailRecipients();
  if (recipients.length === 0) return;

  const { data: { user } } = await supabase.auth.getUser();
  const email = generateNewTicketEmail(ticket, user?.email || 'System');
  email.to = recipients;

  await sendEmail(email, {
    triggerEvent: 'new_ticket',
    relatedEntityType: 'maintenance_ticket',
    relatedEntityId: ticket.id,
  });
}

export async function notifyStatusChange(ticket: {
  id: string;
  propertyCode: string;
  unit: string;
  issueType: string;
  oldStatus: string;
  newStatus: string;
  assignedTo?: string;
}): Promise<void> {
  const settings = await getNotificationSettings();
  if (!settings?.sendOnStatusChange) return;

  const recipients = await getOpsEmailRecipients();
  if (recipients.length === 0) return;

  const { data: { user } } = await supabase.auth.getUser();
  const email = generateStatusChangeEmail(ticket, user?.email || 'System');
  email.to = recipients;

  await sendEmail(email, {
    triggerEvent: 'status_change',
    relatedEntityType: 'maintenance_ticket',
    relatedEntityId: ticket.id,
  });
}

export async function notifyTicketClosed(ticket: {
  id: string;
  propertyCode: string;
  unit: string;
  issueType: string;
  workDone: string;
  timeSpent: string;
  assignedTo: string;
}): Promise<void> {
  const settings = await getNotificationSettings();
  if (!settings?.sendOnTicketClosed) return;

  const recipients = await getOpsEmailRecipients();
  if (recipients.length === 0) return;

  const { data: { user } } = await supabase.auth.getUser();
  const email = generateTicketClosedEmail(ticket, user?.email || 'System');
  email.to = recipients;

  await sendEmail(email, {
    triggerEvent: 'ticket_closed',
    relatedEntityType: 'maintenance_ticket',
    relatedEntityId: ticket.id,
  });
}
