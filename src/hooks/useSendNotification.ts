import { supabase } from '@/integrations/supabase/client';

interface TicketEmailData {
  ticketId: string;
  propertyCode: string;
  propertyAddress: string;
  unit: string;
  reporterName: string;
  phoneHome?: string;
  phoneWork?: string;
  issueType: string;
  description: string;
  bestTimeForRepairs: string;
  status: string;
  createdAt: Date;
}

interface NotificationConfig {
  email_recipients: string[];
  send_on_new_ticket: boolean;
  send_on_status_change: boolean;
  send_on_ticket_closed: boolean;
}

// Generate HTML email template for new ticket
function generateNewTicketEmail(ticket: TicketEmailData): { subject: string; html: string; text: string } {
  const subject = `[NEW] Maintenance Request - ${ticket.propertyCode} Unit ${ticket.unit} - ${ticket.issueType}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #2563eb; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
        .header h1 { margin: 0; font-size: 20px; }
        .content { background: #f8fafc; padding: 20px; border: 1px solid #e2e8f0; }
        .field { margin-bottom: 16px; }
        .label { font-size: 12px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; }
        .value { font-size: 14px; color: #1e293b; margin-top: 4px; }
        .priority { background: #fef3c7; border: 1px solid #f59e0b; padding: 12px; border-radius: 6px; margin-bottom: 16px; }
        .priority-text { color: #92400e; font-weight: 500; }
        .description { background: white; padding: 16px; border-radius: 6px; border: 1px solid #e2e8f0; }
        .footer { padding: 16px; text-align: center; font-size: 12px; color: #64748b; }
        .badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 500; }
        .badge-open { background: #dbeafe; color: #1d4ed8; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>New Maintenance Request</h1>
        </div>
        <div class="content">
          <div class="priority">
            <span class="priority-text">${ticket.issueType}</span>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
            <div class="field">
              <div class="label">Property</div>
              <div class="value"><strong>${ticket.propertyCode}</strong> - ${ticket.propertyAddress}</div>
            </div>
            <div class="field">
              <div class="label">Unit</div>
              <div class="value">${ticket.unit}</div>
            </div>
          </div>

          <div class="field">
            <div class="label">Reporter</div>
            <div class="value">${ticket.reporterName}</div>
            ${ticket.phoneHome ? `<div class="value" style="font-size: 12px;">Home: ${ticket.phoneHome}</div>` : ''}
            ${ticket.phoneWork ? `<div class="value" style="font-size: 12px;">Work: ${ticket.phoneWork}</div>` : ''}
          </div>

          <div class="field">
            <div class="label">Best Time for Repairs</div>
            <div class="value">${ticket.bestTimeForRepairs}</div>
          </div>

          <div class="field">
            <div class="label">Description</div>
            <div class="description">${ticket.description}</div>
          </div>

          <div class="field" style="margin-top: 20px;">
            <div class="label">Status</div>
            <span class="badge badge-open">Open</span>
          </div>
        </div>
        <div class="footer">
          This email was sent from the Maintenance Operations Portal<br>
          Ticket ID: ${ticket.ticketId}
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
NEW MAINTENANCE REQUEST

Property: ${ticket.propertyCode} - ${ticket.propertyAddress}
Unit: ${ticket.unit}
Issue Type: ${ticket.issueType}
Reporter: ${ticket.reporterName}
${ticket.phoneHome ? `Home Phone: ${ticket.phoneHome}` : ''}
${ticket.phoneWork ? `Work Phone: ${ticket.phoneWork}` : ''}
Best Time: ${ticket.bestTimeForRepairs}

Description:
${ticket.description}

Ticket ID: ${ticket.ticketId}
  `.trim();

  return { subject, html, text };
}

// Generate HTML email template for status change
function generateStatusChangeEmail(ticket: TicketEmailData, oldStatus: string): { subject: string; html: string; text: string } {
  const statusColors: Record<string, { bg: string; text: string; label: string }> = {
    'open': { bg: '#dbeafe', text: '#1d4ed8', label: 'Open' },
    'in-progress': { bg: '#fef3c7', text: '#92400e', label: 'In Progress' },
    'closed': { bg: '#d1fae5', text: '#065f46', label: 'Closed' },
  };

  const newStatusInfo = statusColors[ticket.status] || statusColors['open'];
  const subject = `[${newStatusInfo.label.toUpperCase()}] Ticket Update - ${ticket.propertyCode} Unit ${ticket.unit}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #7c3aed; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
        .header h1 { margin: 0; font-size: 20px; }
        .content { background: #f8fafc; padding: 20px; border: 1px solid #e2e8f0; }
        .status-change { text-align: center; padding: 20px; margin-bottom: 16px; }
        .arrow { font-size: 24px; margin: 0 12px; }
        .badge { display: inline-block; padding: 8px 16px; border-radius: 20px; font-size: 14px; font-weight: 500; }
        .field { margin-bottom: 12px; }
        .label { font-size: 12px; color: #64748b; }
        .value { font-size: 14px; color: #1e293b; }
        .footer { padding: 16px; text-align: center; font-size: 12px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Ticket Status Updated</h1>
        </div>
        <div class="content">
          <div class="status-change">
            <span class="badge" style="background: ${statusColors[oldStatus]?.bg || '#e2e8f0'}; color: ${statusColors[oldStatus]?.text || '#333'};">
              ${statusColors[oldStatus]?.label || oldStatus}
            </span>
            <span class="arrow">-></span>
            <span class="badge" style="background: ${newStatusInfo.bg}; color: ${newStatusInfo.text};">
              ${newStatusInfo.label}
            </span>
          </div>

          <div class="field">
            <div class="label">Property</div>
            <div class="value"><strong>${ticket.propertyCode}</strong> - ${ticket.propertyAddress}</div>
          </div>
          <div class="field">
            <div class="label">Unit</div>
            <div class="value">${ticket.unit}</div>
          </div>
          <div class="field">
            <div class="label">Issue</div>
            <div class="value">${ticket.issueType}</div>
          </div>
          <div class="field">
            <div class="label">Reporter</div>
            <div class="value">${ticket.reporterName}</div>
          </div>
        </div>
        <div class="footer">
          Ticket ID: ${ticket.ticketId}
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
TICKET STATUS UPDATED

${statusColors[oldStatus]?.label || oldStatus} -> ${newStatusInfo.label}

Property: ${ticket.propertyCode} - ${ticket.propertyAddress}
Unit: ${ticket.unit}
Issue: ${ticket.issueType}
Reporter: ${ticket.reporterName}

Ticket ID: ${ticket.ticketId}
  `.trim();

  return { subject, html, text };
}

// Fetch notification config from database
async function getNotificationConfig(): Promise<NotificationConfig | null> {
  try {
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

    if (!settings) return null;

    const value = settings.setting_value as Record<string, unknown>;
    return {
      email_recipients: (value.email_recipients as string[]) || [],
      send_on_new_ticket: value.send_on_new_ticket !== false,
      send_on_status_change: value.send_on_status_change !== false,
      send_on_ticket_closed: value.send_on_ticket_closed !== false,
    };
  } catch (error) {
    console.error('Failed to fetch notification config:', error);
    return null;
  }
}

// Send email notification via edge function
async function sendEmailViaEdgeFunction(
  to: string[],
  subject: string,
  html: string,
  text?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('send-email', {
      body: { to, subject, html, text },
    });

    if (error) {
      console.error('Edge function error:', error);
      return { success: false, error: error.message };
    }

    return { success: data?.success ?? false, error: data?.error };
  } catch (error) {
    console.error('Failed to call edge function:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

// Main function to send new ticket notification
export async function sendNewTicketNotification(ticket: TicketEmailData): Promise<{ success: boolean; error?: string }> {
  const config = await getNotificationConfig();

  if (!config) {
    console.log('No notification config found, skipping email');
    return { success: true }; // Not an error, just not configured
  }

  if (!config.send_on_new_ticket) {
    console.log('New ticket notifications disabled');
    return { success: true };
  }

  if (config.email_recipients.length === 0) {
    console.log('No email recipients configured');
    return { success: true };
  }

  const { subject, html, text } = generateNewTicketEmail(ticket);
  return sendEmailViaEdgeFunction(config.email_recipients, subject, html, text);
}

// Main function to send status change notification
export async function sendStatusChangeNotification(
  ticket: TicketEmailData,
  oldStatus: string
): Promise<{ success: boolean; error?: string }> {
  const config = await getNotificationConfig();

  if (!config) {
    return { success: true };
  }

  // Check if we should send based on the type of change
  const isClosing = ticket.status === 'closed';
  if (isClosing && !config.send_on_ticket_closed) {
    return { success: true };
  }
  if (!isClosing && !config.send_on_status_change) {
    return { success: true };
  }

  if (config.email_recipients.length === 0) {
    return { success: true };
  }

  const { subject, html, text } = generateStatusChangeEmail(ticket, oldStatus);
  return sendEmailViaEdgeFunction(config.email_recipients, subject, html, text);
}

// Hook for components to use
export function useSendNotification() {
  return {
    sendNewTicketNotification,
    sendStatusChangeNotification,
  };
}
