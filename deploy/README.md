# Putting StateWide online

`setup.sh` turns a new Ubuntu 24.04 server into a running StateWide: the app, its Postgres database, HTTPS, a firewall, security
updates and a nightly backup. It holds no passwords. One server with 2 GB of memory is enough to start.

## On DigitalOcean

1. On the page for [a new Droplet](https://cloud.digitalocean.com/droplets/new) choose a region near the office, **Ubuntu 24.04
   (LTS) x64**, and the Basic plan with a Regular CPU and 2 GB. Turn on **daily backups**.
2. Under **Additional Options**, enable **Startup scripts** and paste this, with the real web address in place of
   `app.example.com`:
   ```sh
   #!/bin/bash
   curl -fsSL https://raw.githubusercontent.com/Alonerism/statewide/main/deploy/setup.sh -o /root/setup.sh
   SITE=app.example.com bash /root/setup.sh
   ```
3. Create the Droplet and copy its IP address. Where the company's web address is managed, add an **A record** for the new
   address that points to that IP. The HTTPS certificate then arrives by itself, usually within minutes.
4. The setup takes a few minutes. Then open the Droplet's **Console** and add the first person. It prints a link for choosing a
   password:
   ```sh
   statewide office "Full Name" name@example.com
   ```

If something looks wrong, run `statewide status`. What the setup did is in `/var/log/cloud-init-output.log`, and running
`bash /root/setup.sh` again is safe.

## The first data

Sign in, open **Yardi** at the top, and add the rent roll as CSV or Excel. Check the columns, look over the list, and save. That
makes every building and apartment. The other people in the office and the building managers are added under **People**.

## Looking after it

| Command | What it does |
|---|---|
| `statewide status` | Says whether the app, the web address and the backups work |
| `statewide update` | Installs the newest version. If it does not start, the one before comes back |
| `statewide backup` | Makes a backup now. One is made every night at 1:30 and kept for 30 days |
| `statewide restore <file>` | Goes back to a backup from `/var/backups/statewide`. The data from before stays in a second database |

The nightly backups are on the server itself. DigitalOcean's daily backups copy the whole server, those included, to another
place. Without them a lost server means lost data, so keep them on.

A new version is only installed when someone runs `statewide update`. Security updates for Ubuntu install by themselves.

## How it was tested

On Ubuntu 24.04 in a container, over HTTPS with a local certificate: a first install, running it again, signing in, importing a rent
roll, a photo, a backup and restore, a damaged backup, an update that fails, one that works, and a restart. Not tested yet: a real
Droplet and a real certificate.
