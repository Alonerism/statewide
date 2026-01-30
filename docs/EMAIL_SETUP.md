# Email Notification Setup Guide

This guide explains how to set up email notifications for the Maintenance Operations Portal.

## Overview

When properly configured, the system will send email notifications to designated recipients when:
- A new maintenance request is submitted
- A ticket status changes (open → in progress)
- A ticket is closed/resolved

## Prerequisites

1. **Supabase Project** - You need a Supabase project with the database migrations applied
2. **Resend Account** - We use [Resend](https://resend.com) for sending emails (free tier: 3,000 emails/month)
3. **Verified Domain** (optional) - For production, verify your domain in Resend for better deliverability

## Step 1: Set Up Resend

1. Create a free account at [resend.com](https://resend.com)
2. Go to **API Keys** and create a new API key
3. Copy the API key (starts with `re_`)

### Optional: Verify Your Domain
For production use, verify your domain in Resend:
1. Go to **Domains** in Resend
2. Add your domain
3. Add the DNS records to your domain provider
4. Wait for verification (usually a few minutes)

## Step 2: Configure Supabase Environment Variables

In your Supabase project dashboard:

1. Go to **Project Settings** → **Edge Functions**
2. Add the following environment variables:

```
RESEND_API_KEY=re_your_api_key_here
FROM_EMAIL=Maintenance Portal <noreply@yourdomain.com>
```

If you don't have a verified domain, use Resend's default:
```
FROM_EMAIL=Maintenance Portal <onboarding@resend.dev>
```

## Step 3: Deploy Edge Functions

From your project root, deploy the edge functions:

```bash
# Login to Supabase
supabase login

# Link to your project
supabase link --project-ref your-project-ref

# Deploy the email functions
supabase functions deploy send-email
supabase functions deploy process-email-queue
```

## Step 4: Apply Database Migration

Apply the email trigger migration:

```bash
supabase db push
```

Or run the migration manually in the SQL Editor:
- Copy contents of `supabase/migrations/004_email_trigger.sql`
- Paste into Supabase SQL Editor and run

## Step 5: Set Up Scheduled Processing (Optional)

For reliable email delivery, set up a cron job to process the email queue:

1. Go to **Database** → **Extensions** and enable `pg_cron`
2. Run this SQL to process the queue every minute:

```sql
SELECT cron.schedule(
  'process-email-queue',
  '* * * * *',  -- Every minute
  $$
    SELECT net.http_post(
      url := 'https://your-project-ref.supabase.co/functions/v1/process-email-queue',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key')
      )
    );
  $$
);
```

Alternatively, you can call the process-email-queue function manually or from a webhook.

## Step 6: Configure Recipients in the App

1. Log into the app as an admin (back-office role)
2. Go to **Settings**
3. Add email recipients who should receive notifications
4. Configure which events trigger emails

## Testing

To test the email setup:

1. Create a test maintenance request
2. Check the email queue: `SELECT * FROM email_queue ORDER BY created_at DESC LIMIT 10;`
3. Manually trigger queue processing or wait for the cron job
4. Check email logs: `SELECT * FROM email_logs ORDER BY created_at DESC LIMIT 10;`

## Troubleshooting

### Emails not sending
- Check the `email_queue` table for pending items
- Check the `email_logs` table for errors
- Verify RESEND_API_KEY is set correctly
- Check edge function logs in Supabase dashboard

### Recipients not receiving emails
- Check spam folder
- Verify FROM_EMAIL domain is verified in Resend
- Check if recipient emails are correctly configured in Settings

### Edge function errors
```bash
supabase functions logs send-email
supabase functions logs process-email-queue
```

## Email Templates

The system uses HTML email templates for:
- **New Ticket**: Blue header, shows all ticket details
- **Status Change**: Purple header, shows old → new status

Templates are defined in:
- `src/hooks/useSendNotification.ts` (frontend direct send)
- `supabase/functions/process-email-queue/index.ts` (backend queue processing)

## Security Notes

- Email recipients are stored per-organization (multi-tenant isolation)
- Only admins can configure notification settings
- All email sends are logged in `email_logs` table
- RLS policies protect email-related data

## Cost Estimation

With Resend's free tier (3,000 emails/month):
- ~100 tickets/month with 3 status updates each = 400 emails
- Plenty of room for typical property management operations

Paid plans available for higher volume.
