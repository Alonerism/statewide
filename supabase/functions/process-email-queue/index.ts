import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM_EMAIL = Deno.env.get('FROM_EMAIL') || 'Maintenance Portal <noreply@yourdomain.com>';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface TicketData {
  id: string;
  property_code: string;
  property_address: string;
  unit: string;
  reporter_name: string;
  phone_home?: string;
  phone_work?: string;
  issue_type: string;
  description: string;
  best_time_for_repairs: string;
  status: string;
  created_at: string;
}

interface QueueItem {
  id: string;
  org_id: string;
  event_type: 'new_ticket' | 'status_change' | 'ticket_closed';
  ticket_id: string;
  ticket_data: TicketData;
  old_status?: string;
  new_status?: string;
  recipients: string[];
}

function generateNewTicketEmail(ticket: TicketData): { subject: string; html: string } {
  const subject = `[NEW] Maintenance Request - ${ticket.property_code} Unit ${ticket.unit} - ${ticket.issue_type}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #2563eb; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
        .content { background: #f8fafc; padding: 20px; border: 1px solid #e2e8f0; border-top: none; }
        .field { margin-bottom: 16px; }
        .label { font-size: 12px; color: #64748b; text-transform: uppercase; }
        .value { font-size: 14px; color: #1e293b; margin-top: 4px; }
        .priority { background: #fef3c7; border: 1px solid #f59e0b; padding: 12px; border-radius: 6px; margin-bottom: 16px; color: #92400e; font-weight: 500; }
        .description { background: white; padding: 16px; border-radius: 6px; border: 1px solid #e2e8f0; }
        .footer { padding: 16px; text-align: center; font-size: 12px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 style="margin:0; font-size: 20px;">🔧 New Maintenance Request</h1>
      </div>
      <div class="content">
        <div class="priority">⚠️ ${ticket.issue_type}</div>
        <div class="field">
          <div class="label">Property</div>
          <div class="value"><strong>${ticket.property_code}</strong> - ${ticket.property_address}</div>
        </div>
        <div class="field">
          <div class="label">Unit</div>
          <div class="value">${ticket.unit}</div>
        </div>
        <div class="field">
          <div class="label">Reporter</div>
          <div class="value">${ticket.reporter_name}</div>
          ${ticket.phone_home ? `<div class="value" style="font-size: 12px;">📞 Home: ${ticket.phone_home}</div>` : ''}
          ${ticket.phone_work ? `<div class="value" style="font-size: 12px;">📞 Work: ${ticket.phone_work}</div>` : ''}
        </div>
        <div class="field">
          <div class="label">Best Time for Repairs</div>
          <div class="value">🕐 ${ticket.best_time_for_repairs}</div>
        </div>
        <div class="field">
          <div class="label">Description</div>
          <div class="description">${ticket.description}</div>
        </div>
      </div>
      <div class="footer">
        Maintenance Operations Portal • Ticket ID: ${ticket.id}
      </div>
    </body>
    </html>
  `;

  return { subject, html };
}

function generateStatusChangeEmail(ticket: TicketData, oldStatus: string, newStatus: string): { subject: string; html: string } {
  const statusLabels: Record<string, string> = {
    'open': 'Open',
    'in-progress': 'In Progress',
    'closed': 'Closed',
  };

  const subject = `[${statusLabels[newStatus]?.toUpperCase() || newStatus.toUpperCase()}] Ticket Update - ${ticket.property_code} Unit ${ticket.unit}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #7c3aed; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
        .content { background: #f8fafc; padding: 20px; border: 1px solid #e2e8f0; border-top: none; }
        .status-change { text-align: center; padding: 20px; margin-bottom: 16px; }
        .badge { display: inline-block; padding: 8px 16px; border-radius: 20px; font-size: 14px; font-weight: 500; }
        .badge-open { background: #dbeafe; color: #1d4ed8; }
        .badge-progress { background: #fef3c7; color: #92400e; }
        .badge-closed { background: #d1fae5; color: #065f46; }
        .field { margin-bottom: 12px; }
        .label { font-size: 12px; color: #64748b; }
        .value { font-size: 14px; color: #1e293b; }
        .footer { padding: 16px; text-align: center; font-size: 12px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="header">
        <h1 style="margin:0; font-size: 20px;">📋 Ticket Status Updated</h1>
      </div>
      <div class="content">
        <div class="status-change">
          <span class="badge badge-${oldStatus === 'in-progress' ? 'progress' : oldStatus}">${statusLabels[oldStatus] || oldStatus}</span>
          <span style="margin: 0 12px; font-size: 24px;">→</span>
          <span class="badge badge-${newStatus === 'in-progress' ? 'progress' : newStatus}">${statusLabels[newStatus] || newStatus}</span>
        </div>
        <div class="field">
          <div class="label">Property</div>
          <div class="value"><strong>${ticket.property_code}</strong> - ${ticket.property_address}</div>
        </div>
        <div class="field">
          <div class="label">Unit</div>
          <div class="value">${ticket.unit}</div>
        </div>
        <div class="field">
          <div class="label">Issue</div>
          <div class="value">${ticket.issue_type}</div>
        </div>
      </div>
      <div class="footer">
        Maintenance Operations Portal • Ticket ID: ${ticket.id}
      </div>
    </body>
    </html>
  `;

  return { subject, html };
}

async function sendEmail(to: string[], subject: string, html: string): Promise<{ success: boolean; error?: string }> {
  if (!RESEND_API_KEY) {
    return { success: false, error: 'RESEND_API_KEY not configured' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to,
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      return { success: false, error: JSON.stringify(errorData) };
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Get unprocessed queue items
    const { data: queueItems, error: fetchError } = await supabase
      .from('email_queue')
      .select('*')
      .eq('processed', false)
      .order('created_at', { ascending: true })
      .limit(50);

    if (fetchError) {
      throw new Error(`Failed to fetch queue: ${fetchError.message}`);
    }

    if (!queueItems || queueItems.length === 0) {
      return new Response(
        JSON.stringify({ success: true, processed: 0 }),
        { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
      );
    }

    let processed = 0;
    let errors = 0;

    for (const item of queueItems as QueueItem[]) {
      let emailContent: { subject: string; html: string };

      if (item.event_type === 'new_ticket') {
        emailContent = generateNewTicketEmail(item.ticket_data);
      } else {
        emailContent = generateStatusChangeEmail(
          item.ticket_data,
          item.old_status || 'open',
          item.new_status || item.ticket_data.status
        );
      }

      const recipients = Array.isArray(item.recipients) ? item.recipients : [];

      if (recipients.length === 0) {
        // Mark as processed with no recipients
        await supabase
          .from('email_queue')
          .update({ processed: true, processed_at: new Date().toISOString(), error: 'No recipients' })
          .eq('id', item.id);
        continue;
      }

      const result = await sendEmail(recipients, emailContent.subject, emailContent.html);

      // Update queue item
      await supabase
        .from('email_queue')
        .update({
          processed: true,
          processed_at: new Date().toISOString(),
          error: result.error || null,
        })
        .eq('id', item.id);

      // Log the email
      await supabase.from('email_logs').insert({
        org_id: item.org_id,
        trigger_event: item.event_type,
        sender_email: FROM_EMAIL,
        recipient_emails: recipients,
        subject: emailContent.subject,
        body_preview: item.ticket_data.issue_type,
        related_entity_type: 'maintenance_ticket',
        related_entity_id: item.ticket_id,
        status: result.success ? 'sent' : 'failed',
        error_message: result.error,
      });

      if (result.success) {
        processed++;
      } else {
        errors++;
      }
    }

    return new Response(
      JSON.stringify({ success: true, processed, errors }),
      { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );
  } catch (error) {
    console.error('Process queue error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );
  }
});
