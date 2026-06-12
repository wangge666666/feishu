// === PM2 Ecosystem Config for production deployment ===
// Usage:
//   pm2 start ecosystem.config.js
//   pm2 save
//   pm2 startup  (auto-start on boot)

module.exports = {
  apps: [{
    name: "feishu-video-crawler",
    script: "./server/index.js",
    instances: 1,
    exec_mode: "fork",
    env: {
      NODE_ENV: "production",
      PORT: 3000
    },
    error_file: "./logs/err.log",
    out_file: "./logs/out.log",
    log_file: "./logs/combined.log",
    time: true,
    max_memory_restart: "1G",
    restart_delay: 5000,
    max_restarts: 10,
    // Health check
    wait_ready: false,
    listen_timeout: 5000,
    kill_timeout: 5000
  }]
};
