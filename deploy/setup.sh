#!/usr/bin/env bash
# Puts StateWide on a new Ubuntu 24.04 server, with its database, HTTPS, nightly backups and a firewall.
# Safe to run again: it only adds or updates. deploy/README.md says how to use it.
set -euo pipefail
umask 022

SETTINGS=/etc/statewide/env
HOME_DIR=/opt/statewide
NODE_VERSION=22.24.0

[ "$(id -u)" = 0 ] || { echo 'Run this as root.'; exit 1; }
. /etc/os-release
[ "$ID $VERSION_ID" = 'ubuntu 24.04' ] || { echo 'This needs Ubuntu 24.04.'; exit 1; }
case $(uname -m) in
  x86_64) arch=x64 sha=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2 ;;
  *) echo 'This needs an ordinary Intel or AMD server.'; exit 1 ;;
esac

# What was chosen the first time is kept, unless it is given again.
kept() { [ -f $HOME_DIR/choices ] && sed -n "s/^$1=//p" $HOME_DIR/choices || true; }
SITE=${SITE:-$(kept SITE)}
REPO=${REPO:-$(kept REPO)}
REPO=${REPO:-https://github.com/Alonerism/statewide.git}
BRANCH=${BRANCH:-$(kept BRANCH)}
BRANCH=${BRANCH:-main}
[[ $SITE =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo 'Say which web address it gets, for example SITE=app.example.com'; exit 1; }

step() { printf '\n== %s\n' "$*"; }

step 'Installing Postgres, the web server and security updates'
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
# A new server may still be busy with its own first updates.
apt-get -o DPkg::Lock::Timeout=600 -qq update
apt-get -o DPkg::Lock::Timeout=600 -qq install -y postgresql caddy git curl ca-certificates xz-utils ufw unattended-upgrades >/dev/null
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

if ! swapon --show | grep -q . && [ ! -f /swapfile ]; then
  step 'Adding spare memory on disk'
  if fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then
    echo '/swapfile none swap sw 0 0' >>/etc/fstab
  else
    rm -f /swapfile
  fi
fi

if [ ! -x /opt/node-$NODE_VERSION/bin/node ]; then
  step "Installing Node $NODE_VERSION"
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/node.tar.xz" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.xz"
  echo "$sha  $tmp/node.tar.xz" | sha256sum -c --quiet
  mkdir "$tmp/node"
  tar -xJf "$tmp/node.tar.xz" -C "$tmp/node" --strip-components=1 --no-same-owner
  chmod 755 "$tmp/node"
  rm -rf /opt/node-$NODE_VERSION
  mv "$tmp/node" /opt/node-$NODE_VERSION
  rm -rf "$tmp"
fi
ln -sfn /opt/node-$NODE_VERSION /opt/node

step 'Making the database and folders'
id statewide >/dev/null 2>&1 || useradd --system --home-dir /var/lib/statewide --shell /usr/sbin/nologin statewide
install -d -o statewide -g statewide -m 700 /var/lib/statewide /var/lib/statewide/files /var/backups/statewide
install -d -m 755 $HOME_DIR $HOME_DIR/releases
systemctl enable --now postgresql >/dev/null 2>&1
as_postgres() { (cd / && runuser -u postgres -- "$@"); }
[ "$(as_postgres psql -tAc "select 1 from pg_roles where rolname = 'statewide'")" = 1 ] || as_postgres createuser statewide
[ "$(as_postgres psql -tAc "select 1 from pg_database where datname = 'statewide'")" = 1 ] || as_postgres createdb -O statewide statewide

# Postgres knows the system user statewide by itself, so there is no password to keep.
install -d -m 755 /etc/statewide
cat >$SETTINGS <<EOF
DATABASE_URL=postgres://statewide@localhost/statewide?host=/var/run/postgresql
PUBLIC_URL=https://$SITE
PORT=3000
HOST=127.0.0.1
BEHIND_PROXY=1
FILES_DIR=/var/lib/statewide/files
TZ=America/Los_Angeles
EOF
chmod 644 $SETTINGS
printf 'SITE=%s\nREPO=%s\nBRANCH=%s\n' "$SITE" "$REPO" "$BRANCH" >$HOME_DIR/choices

cat >/etc/systemd/system/statewide.service <<EOF
[Unit]
Description=StateWide
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=statewide
WorkingDirectory=$HOME_DIR/current
EnvironmentFile=$SETTINGS
Environment=NODE_ENV=production
ExecStart=/opt/node/bin/node dist-server/main.mjs
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/statewide

[Install]
WantedBy=multi-user.target
EOF

cat >/etc/systemd/system/statewide-backup.service <<EOF
[Unit]
Description=Save StateWide's database and files

[Service]
Type=oneshot
ExecStart=/usr/local/bin/statewide backup
EOF
cat >/etc/systemd/system/statewide-backup.timer <<EOF
[Unit]
Description=Save StateWide every night

[Timer]
OnCalendar=*-*-* 01:30:00 America/Los_Angeles
Persistent=true

[Install]
WantedBy=timers.target
EOF

cat >/etc/caddy/Caddyfile <<EOF
$SITE {
	encode gzip
	${TLS:+tls $TLS}
	reverse_proxy 127.0.0.1:3000
}
EOF

step 'Closing every door except the web and remote administration'
ufw limit 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null || echo 'The firewall did not start. Check it with: ufw status'

cat >/usr/local/bin/statewide <<'EOF'
#!/usr/bin/env bash
# Looks after StateWide on this server. Written by deploy/setup.sh.
set -euo pipefail
umask 022
[ "$(id -u)" = 0 ] || { echo 'Run this as root, or with sudo in front.'; exit 1; }
cd /opt/statewide
app() { (cd /opt/statewide/current && runuser -u statewide -- /opt/node/bin/node --env-file=/etc/statewide/env dist-server/admin.mjs "$@"); }
healthy() {
  for _ in $(seq 30); do
    curl -fsS --noproxy '*' -m 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}
switch_to() { ln -sfn "$1" current.new && mv -T current.new current && systemctl restart statewide; }

case ${1:-} in
  office|owner)
    [ $# = 3 ] || { echo "statewide $1 \"Full Name\" name@example.com"; exit 1; }
    app "$1" "$2" "$3" ;;
  backup) app backup /var/backups/statewide ;;
  update)
    . ./choices
    work=$(mktemp -d /opt/statewide/releases/new.XXXXXX)
    trap 'rm -rf "$work"' EXIT
    git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$work"
    version=$(git -C "$work" rev-parse --short=12 HEAD)
    release=/opt/statewide/releases/$version
    before=$(readlink -f current 2>/dev/null || true)
    if [ "$before" = "$release" ] && healthy; then echo "Already on the newest version, $version."; exit 0; fi
    if [ ! -d "$release" ]; then
      chown -R statewide: "$work"
      # The downloaded packages run as the app's own user, never as root.
      runuser -u statewide -- env HOME="$work/.home" PATH="/opt/node/bin:$PATH" bash -c 'cd "$1" && npm ci --no-audit --no-fund --loglevel=error && npm run -s build' _ "$work"
      rm -rf "$work/node_modules" "$work/.home" "$work/.git"
      chown -R root: "$work"
      chmod -R u=rwX,go=rX "$work"
      mv -T "$work" "$release"
    fi
    if [ -d "$before" ]; then app backup /var/backups/statewide; fi
    switch_to "$release"
    if healthy; then
      echo "StateWide now runs version $version."
      ls -1dt releases/*/ | tail -n +4 | while read -r old; do [ "$(readlink -f "$old")" = "$release" ] || rm -rf "$old"; done
    else
      journalctl -u statewide -n 30 --no-pager || true
      if [ -d "$before" ] && [ "$before" != "$release" ]; then switch_to "$before"; echo "The new version did not start, so the one before it is back."; else echo 'StateWide did not start.'; fi
      exit 1
    fi ;;
  restore)
    file=$(readlink -f "${2:-}" 2>/dev/null || true)
    [ -f "$file" ] || { echo 'statewide restore /var/backups/statewide/statewide-2027-01-31.dump'; exit 1; }
    as_postgres() { (cd / && runuser -u postgres -- "$@"); }
    kept="statewide_before_$(date +%Y%m%d_%H%M%S)"
    # The backup goes into a new database first, so a bad file changes nothing.
    as_postgres dropdb --if-exists statewide_restored
    as_postgres createdb -O statewide statewide_restored
    runuser -u statewide -- pg_restore --no-owner --exit-on-error --dbname=statewide_restored <"$file"
    systemctl stop statewide
    as_postgres psql -qc "alter database statewide rename to $kept"
    as_postgres psql -qc 'alter database statewide_restored rename to statewide'
    # Photos are never changed or thrown away, so only missing ones come back.
    if [ -d "$(dirname "$file")/files" ]; then cp -r --update=none --preserve=mode "$(dirname "$file")/files/." /var/lib/statewide/files/; chown -R statewide: /var/lib/statewide/files; fi
    systemctl start statewide
    healthy && echo "Restored. The data from before is still in the database $kept." || { echo 'StateWide does not answer. See: journalctl -u statewide -n 50'; exit 1; } ;;
  status)
    . ./choices
    healthy && echo 'The app and its database work.' || echo 'The app does not answer. See: journalctl -u statewide -n 50'
    curl -fsS -m 10 "https://$SITE/api/health" >/dev/null 2>&1 && echo "https://$SITE works." || echo "https://$SITE does not answer yet. The address has to point at this server first. See: journalctl -u caddy -n 50"
    ls -1t /var/backups/statewide/*.dump 2>/dev/null | head -1 | sed 's/^/Newest backup: /' | grep . || echo 'No backup yet. One is made every night.'
    df -h / | awk 'NR==2 { print "Disk: " $5 " of " $2 " used" }' ;;
  *) printf 'statewide office "Full Name" name@example.com   Adds someone to the office and prints their password link\nstatewide owner "Full Name" name@example.com    The same, for the one person who can switch between all views\nstatewide status                                Says whether everything works\nstatewide update                                Installs the newest version\nstatewide backup                                Makes a backup now\nstatewide restore <backup file>                 Goes back to a backup, and keeps the data from before\n'; exit 1 ;;
esac
EOF
chmod 755 /usr/local/bin/statewide

step 'Building and starting StateWide. This takes a few minutes'
systemctl daemon-reload
systemctl enable statewide statewide-backup.timer >/dev/null 2>&1
/usr/local/bin/statewide update
systemctl restart statewide
systemctl start statewide-backup.timer
systemctl enable caddy >/dev/null 2>&1
systemctl restart caddy

step "Ready. Point $SITE at this server, then add the first person: statewide owner \"Full Name\" name@example.com"
