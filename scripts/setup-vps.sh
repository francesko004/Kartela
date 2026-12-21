#!/bin/bash
# =============================================================================
# KARTELA.AL — VPS SETUP SCRIPT
# =============================================================================
# Run this on a fresh Ubuntu 22.04/24.04 VPS before deploying.
# This script installs Docker, configures firewall, and sets up directories.
# =============================================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

PROJECT_DIR="/opt/kartela"
BACKUP_DIR="$PROJECT_DIR/backups"

echo -e "${BLUE}=== Kartela.al VPS Setup ===${NC}"
echo ""

# 1. Update system
echo -e "${BLUE}Updating system packages...${NC}"
sudo apt update && sudo apt upgrade -y

# 2. Install essential packages
echo -e "${BLUE}Installing essential packages...${NC}"
sudo apt install -y curl wget git openssl ufw fail2ban cron python3

# 3. Install Docker & Docker Compose
echo -e "${BLUE}Installing Docker...${NC}"
if ! command -v docker &> /dev/null; then
    sudo apt install -y docker.io docker-compose-plugin
    sudo systemctl enable docker
    sudo systemctl start docker
    sudo usermod -aG docker "$USER"
    echo -e "${GREEN}✓ Docker installed${NC}"
else
    echo -e "${GREEN}✓ Docker already installed${NC}"
fi

# 4. Configure firewall
echo -e "${BLUE}Configuring firewall (UFW)...${NC}"
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp    comment 'SSH'
sudo ufw allow 80/tcp    comment 'HTTP'
sudo ufw allow 443/tcp   comment 'HTTPS'

# Ask before enabling
read -p "Enable UFW firewall? (Y/n): " enable_ufw
if [[ ! "$enable_ufw" =~ ^[Nn]$ ]]; then
    sudo ufw enable
    echo -e "${GREEN}✓ Firewall enabled${NC}"
else
    echo -e "${YELLOW}⚠ Firewall not enabled. Enable manually later with: sudo ufw enable${NC}"
fi

# 5. Configure fail2ban
echo -e "${BLUE}Configuring fail2ban...${NC}"
sudo systemctl enable fail2ban
sudo systemctl start fail2ban

# 6. Project directory
# Do NOT create /opt/kartela (or subdirs) here: `git clone <repo> /opt/kartela`
# requires a non-existent or empty target, and root-owned dirs block the clone.
echo -e "${BLUE}Project directory is created by the clone step below.${NC}"

# 7. Set up cron: backup, verification, watchdog, monitor, reminders, retention
echo -e "${BLUE}Installing cron jobs...${NC}"
BACKUP_LOG_DIR="$BACKUP_DIR"
add_cron() {
    local line="$1" marker="$2"
    if ! (crontab -l 2>/dev/null | grep -F "$marker") > /dev/null; then
        (crontab -l 2>/dev/null; echo "$line") | crontab -
        echo -e "${GREEN}✓ cron added: $marker${NC}"
    else
        echo -e "${GREEN}✓ cron already exists: $marker${NC}"
    fi
}
# The scripts read CRON_SECRET / ALERT_WEBHOOK from /opt/kartela/.env directly.
add_cron "0 2 * * * $PROJECT_DIR/scripts/backup.sh >> $BACKUP_LOG_DIR/backup.log 2>&1" "$PROJECT_DIR/scripts/backup.sh"
add_cron "30 2 * * * $PROJECT_DIR/scripts/verify-backup.sh >> $BACKUP_LOG_DIR/verify.log 2>&1" "$PROJECT_DIR/scripts/verify-backup.sh"
add_cron "*/5 * * * * $PROJECT_DIR/scripts/healthcheck.sh >> $BACKUP_LOG_DIR/watchdog.log 2>&1" "$PROJECT_DIR/scripts/healthcheck.sh"
add_cron "* * * * * $PROJECT_DIR/scripts/monitor.sh >> $BACKUP_LOG_DIR/monitor.log 2>&1" "$PROJECT_DIR/scripts/monitor.sh"
add_cron "*/30 * * * * $PROJECT_DIR/scripts/appointment-reminders.sh >> $BACKUP_LOG_DIR/reminders.log 2>&1" "$PROJECT_DIR/scripts/appointment-reminders.sh"
add_cron "0 3 * * * $PROJECT_DIR/scripts/audit-retention.sh >> $BACKUP_LOG_DIR/audit-retention.log 2>&1" "$PROJECT_DIR/scripts/audit-retention.sh"

# 8. Create systemd service for Kartela (optional)
echo -e "${BLUE}Creating systemd service...${NC}"
sudo tee /etc/systemd/system/kartela.service > /dev/null <<EOF
[Unit]
Description=Kartela.al EMR Platform
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=$PROJECT_DIR
ExecStart=/usr/bin/docker compose -f docker-compose.prod.yml up -d
ExecStop=/usr/bin/docker compose -f docker-compose.prod.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable kartela.service

# 9. Create a log rotation config
echo -e "${BLUE}Setting up log rotation...${NC}"
sudo tee /etc/logrotate.d/kartela > /dev/null <<EOF
$PROJECT_DIR/backups/*.log {
    daily
    rotate 7
    compress
    missingok
    notifempty
    # copytruncate keeps the cron user's ownership/mode; `create root root`
    # would leave the fresh log unwritable by the non-root cron user.
    copytruncate
}
EOF

# 10. Summary
echo ""
echo -e "${GREEN}=== VPS SETUP COMPLETE ===${NC}"
echo ""
echo "Project directory: $PROJECT_DIR"
echo "Backup directory:  $BACKUP_DIR"
echo ""
echo "Next steps:"
echo "  1. Clone the repo into the (not-yet-existing) project dir and hand it to your user:"
echo "       sudo git clone <repo-url> $PROJECT_DIR"
echo "       sudo chown -R \$USER:\$USER $PROJECT_DIR"
echo "       mkdir -p $BACKUP_DIR && chmod 700 $BACKUP_DIR"
echo "  2. Run the deploy script: cd $PROJECT_DIR && ./deploy.sh"
echo "  3. Configure DNS: app.kartela.al → $(curl -s ifconfig.me || echo 'your-vps-ip')"
echo "  4. Configure DNS: api.kartela.al → $(curl -s ifconfig.me || echo 'your-vps-ip')"
echo ""
echo "Useful commands:"
echo "  Start:   sudo systemctl start kartela"
echo "  Stop:    sudo systemctl stop kartela"
echo "  Status:  sudo systemctl status kartela"
echo "  Logs:    docker compose -f $PROJECT_DIR/docker-compose.prod.yml logs -f"
echo ""
echo -e "${YELLOW}Note: You may need to log out and back in for Docker group changes to take effect.${NC}"
