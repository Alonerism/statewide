# Operations Console - Production Deployment Guide

This guide covers deploying the Operations Console to production using Vercel (frontend) and Supabase (backend).

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Supabase Setup](#supabase-setup)
3. [Vercel Deployment](#vercel-deployment)
4. [Environment Variables](#environment-variables)
5. [Email Notifications Setup](#email-notifications-setup)
6. [Domain Configuration](#domain-configuration)
7. [Post-Deployment Checklist](#post-deployment-checklist)
8. [Troubleshooting](#troubleshooting)

---

## Prerequisites

Before starting, ensure you have:

- [ ] **Node.js 18+** installed locally
- [ ] **Git** repository access (GitHub, GitLab, or Bitbucket)
- [ ] **Supabase account** - [Sign up free](https://supabase.com)
- [ ] **Vercel account** - [Sign up free](https://vercel.com)
- [ ] **Resend account** (for emails) - [Sign up free](https://resend.com)
- [ ] **Domain name** (optional, for custom domain)

---

## Supabase Setup

### Step 1: Create a New Supabase Project

1. Go to [Supabase Dashboard](https://supabase.com/dashboard)
2. Click **"New Project"**
3. Fill in:
   - **Name**: `operations-console-prod` (or your preferred name)
   - **Database Password**: Generate a strong password and **save it securely**
   - **Region**: Choose closest to your users
4. Click **"Create new project"**
5. Wait 2-3 minutes for provisioning

### Step 2: Run Database Migrations

Run migrations in order via the **SQL Editor** (Supabase Dashboard > SQL Editor):

```
1. supabase/migrations/001_initial_schema.sql
2. supabase/migrations/002_notification_settings_seed.sql
3. supabase/migrations/003_ticket_photos.sql
4. supabase/migrations/004_email_trigger.sql
```

**To run each migration:**
1. Open the SQL file in your code editor
2. Copy the entire contents
3. Paste into Supabase SQL Editor
4. Click **"Run"**
5. Verify "Success" message before proceeding to next file

### Step 3: Configure Storage Bucket

1. Go to **Storage** in the Supabase Dashboard
2. Click **"New Bucket"**
3. Configure:
   - **Name**: `ticket-photos`
   - **Public bucket**: OFF (disabled)
   - **File size limit**: 10 MB
   - **Allowed MIME types**: `image/jpeg, image/png, image/gif, image/webp`
4. Click **"Create bucket"**
5. Run the storage policies from `supabase/storage-setup.sql` in SQL Editor

### Step 4: Configure Authentication

1. Go to **Authentication > Providers**
2. Ensure **Email** provider is enabled (default)
3. Go to **Authentication > URL Configuration**
4. Set **Site URL** to your production domain:
   - Before custom domain: `https://your-app.vercel.app`
   - After custom domain: `https://yourdomain.com`
5. Add **Redirect URLs**:
   ```
   https://your-app.vercel.app/**
   https://yourdomain.com/**
   http://localhost:8080/**
   ```

### Step 5: Get API Credentials

1. Go to **Project Settings > API**
2. Copy and save:
   - **Project URL**: `https://xxxxx.supabase.co`
   - **anon public** key: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
   - **service_role** key: (save securely, never expose in frontend)

### Step 6: Deploy Edge Functions

#### Install Supabase CLI

```bash
# macOS
brew install supabase/tap/supabase

# npm (any platform)
npm install -g supabase
```

#### Link and Deploy

```bash
# Login to Supabase
supabase login

# Link to your project (get project ref from Dashboard URL)
supabase link --project-ref your-project-ref

# Deploy edge functions
supabase functions deploy send-email
supabase functions deploy process-email-queue
```

### Step 7: Set Edge Function Secrets

1. Go to **Edge Functions > Manage Secrets** in Supabase Dashboard
2. Add the following secrets:

| Secret Name | Value | Description |
|-------------|-------|-------------|
| `RESEND_API_KEY` | `re_xxxxxxxxxxxx` | From Resend Dashboard > API Keys |
| `FROM_EMAIL` | `Maintenance Portal <noreply@yourdomain.com>` | Sender email address |

**Note**: `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are automatically available to Edge Functions.

---

## Vercel Deployment

### Step 1: Import Project

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click **"Add New" > "Project"**
3. Select your Git repository
4. Vercel auto-detects Vite configuration

### Step 2: Configure Build Settings

Vercel should auto-detect these, but verify:

| Setting | Value |
|---------|-------|
| **Framework Preset** | Vite |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **Install Command** | `npm install` |
| **Node.js Version** | 18.x or 20.x |

### Step 3: Add Environment Variables

Add these in **Project Settings > Environment Variables**:

| Variable | Value | Environment |
|----------|-------|-------------|
| `VITE_SUPABASE_URL` | `https://xxxxx.supabase.co` | Production |
| `VITE_SUPABASE_ANON_KEY` | `eyJhbGciOiJIUzI1NiIs...` | Production |

**Important**: Variables prefixed with `VITE_` are exposed to the frontend. This is intentional for the anon key (it's safe to expose).

### Step 4: Deploy

1. Click **"Deploy"**
2. Wait for build to complete (usually 1-2 minutes)
3. Vercel provides a preview URL: `https://your-project.vercel.app`

### Step 5: Update Supabase Auth URLs

After getting your Vercel URL:

1. Go to **Supabase Dashboard > Authentication > URL Configuration**
2. Update **Site URL** to your Vercel domain
3. Add Vercel URL to **Redirect URLs**

---

## Environment Variables

### Frontend (Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_SUPABASE_URL` | Yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |

### Edge Functions (Supabase Secrets)

| Variable | Required | Description |
|----------|----------|-------------|
| `RESEND_API_KEY` | Yes* | Resend API key for emails |
| `FROM_EMAIL` | No | Sender email (default provided) |

*Required only if email notifications are enabled

---

## Email Notifications Setup

### Step 1: Create Resend Account

1. Go to [Resend](https://resend.com) and sign up
2. Verify your email address

### Step 2: Add and Verify Domain (Recommended)

1. Go to **Domains** in Resend Dashboard
2. Click **"Add Domain"**
3. Enter your domain (e.g., `yourdomain.com`)
4. Add the DNS records Resend provides:
   - SPF record
   - DKIM records
   - (Optional) DMARC record
5. Wait for verification (usually 5-30 minutes)

**For Testing**: You can use `onboarding@resend.dev` as the FROM_EMAIL without domain verification.

### Step 3: Get API Key

1. Go to **API Keys** in Resend Dashboard
2. Click **"Create API Key"**
3. Name it (e.g., `operations-console-prod`)
4. Copy the key (shown only once!)
5. Add to Supabase Edge Function secrets

### Step 4: Configure Notification Settings

In the application:

1. Log in as an admin user
2. Go to **Settings > Notifications**
3. Enable desired notifications:
   - New ticket created
   - Status changes
   - Ticket closed
4. Add recipient email addresses
5. Save settings

---

## Domain Configuration

### Custom Domain on Vercel

1. Go to **Project Settings > Domains** in Vercel
2. Click **"Add"**
3. Enter your domain (e.g., `app.yourdomain.com`)
4. Add the DNS records Vercel provides:

   **For apex domain (yourdomain.com)**:
   ```
   Type: A
   Name: @
   Value: 76.76.21.21
   ```

   **For subdomain (app.yourdomain.com)**:
   ```
   Type: CNAME
   Name: app
   Value: cname.vercel-dns.com
   ```

5. Wait for SSL certificate provisioning (automatic)

### Update Auth URLs

After domain is configured:

1. **Supabase Dashboard > Authentication > URL Configuration**
   - Update **Site URL** to `https://yourdomain.com`
   - Update **Redirect URLs**

2. **Update FROM_EMAIL** in Edge Function secrets to use your domain

---

## Post-Deployment Checklist

### Immediate Verification

- [ ] **Site loads** at Vercel URL without errors
- [ ] **Login page** displays correctly
- [ ] **No console errors** (check browser DevTools)

### Authentication Testing

- [ ] Can **sign up** new user
- [ ] **Confirmation email** received (check spam)
- [ ] Can **log in** with confirmed account
- [ ] Can **log out** successfully
- [ ] **Password reset** flow works

### Core Functionality Testing

- [ ] **Properties** - Can create, view, edit, delete
- [ ] **Maintenance Tickets** - Can create with all fields
- [ ] **Photo Upload** - Can upload ticket photos
- [ ] **Status Changes** - Open > In Progress > Closed
- [ ] **Inventory** - Can add/edit items
- [ ] **Fleet** - Can add/edit vehicles
- [ ] **Analytics** - Charts display correctly
- [ ] **Settings** - Can update notification preferences

### Email Notification Testing

- [ ] Create test ticket > Email received
- [ ] Change status > Email received
- [ ] Close ticket > Email received
- [ ] Check email formatting looks correct

### Security Verification

- [ ] Non-authenticated users **cannot** access protected routes
- [ ] Users **cannot** see other organizations' data
- [ ] Property managers **cannot** access admin settings
- [ ] RLS policies working (test with different user roles)

### Performance Check

- [ ] Page loads in < 3 seconds
- [ ] Images lazy-load correctly
- [ ] No memory leaks on navigation

---

## Troubleshooting

### "Supabase not configured" in console

**Cause**: Environment variables not set or incorrect

**Fix**:
1. Verify env vars are set in Vercel
2. Check for typos in variable names
3. Redeploy after adding/changing env vars
4. Clear browser cache

### Auth redirect not working

**Cause**: Redirect URLs not configured in Supabase

**Fix**:
1. Add all possible URLs to Supabase > Authentication > URL Configuration
2. Include both with and without trailing slash
3. Include all environments (localhost, vercel preview, production)

### Email notifications not sending

**Cause**: Edge function secrets not set or Resend issue

**Fix**:
1. Verify `RESEND_API_KEY` is set in Supabase Edge Function secrets
2. Check Resend dashboard for failed sends
3. Verify FROM_EMAIL domain is verified in Resend
4. Check Edge Function logs: Supabase > Edge Functions > Logs

### Photo upload fails

**Cause**: Storage bucket not configured or RLS policies missing

**Fix**:
1. Verify `ticket-photos` bucket exists
2. Run storage-setup.sql policies
3. Check bucket is set to private (not public)
4. Verify user is authenticated

### "Permission denied" errors

**Cause**: RLS policies not applied or user role incorrect

**Fix**:
1. Verify all migrations ran successfully
2. Check user has correct role in profiles table
3. Run migration SQL again if needed

### Build fails on Vercel

**Cause**: Usually TypeScript errors or missing dependencies

**Fix**:
1. Run `npm run build` locally to see errors
2. Fix any TypeScript errors
3. Ensure all dependencies are in package.json (not just devDependencies for types)
4. Check Node.js version matches local environment

---

## Support

For issues not covered here:

1. Check Supabase logs: Dashboard > Logs
2. Check Vercel build logs: Project > Deployments > Build Logs
3. Check browser console for frontend errors
4. Review Edge Function logs for email issues

---

## Quick Reference

### Key URLs

| Service | URL |
|---------|-----|
| Supabase Dashboard | https://supabase.com/dashboard |
| Vercel Dashboard | https://vercel.com/dashboard |
| Resend Dashboard | https://resend.com/emails |

### CLI Commands

```bash
# Supabase CLI
supabase login
supabase link --project-ref <ref>
supabase functions deploy <function-name>
supabase db push  # Apply local migrations

# Local development
npm install
npm run dev       # Start dev server on port 8080
npm run build     # Production build
npm run preview   # Preview production build
```

### Environment Variable Checklist

**Vercel**:
- [ ] `VITE_SUPABASE_URL`
- [ ] `VITE_SUPABASE_ANON_KEY`

**Supabase Edge Function Secrets**:
- [ ] `RESEND_API_KEY`
- [ ] `FROM_EMAIL`

---

*Last updated: January 2026*
