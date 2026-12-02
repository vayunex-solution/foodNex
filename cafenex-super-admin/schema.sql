CREATE TABLE IF NOT EXISTS super_admins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(120) NOT NULL DEFAULT 'Vayunex Admin',
  role ENUM('founder', 'sales', 'support', 'finance') NOT NULL DEFAULT 'founder',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS saas_plans (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  monthly_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  yearly_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  max_terminals INT NOT NULL DEFAULT 1,
  features_json TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cafe_licenses (
  id VARCHAR(64) PRIMARY KEY,
  cafe_name VARCHAR(190) NOT NULL,
  brand_name VARCHAR(120) DEFAULT '',
  owner_name VARCHAR(120) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  email VARCHAR(190) DEFAULT '',
  city VARCHAR(100) DEFAULT '',
  gstin VARCHAR(32) DEFAULT '',
  plan VARCHAR(40) NOT NULL DEFAULT 'pro',
  status ENUM('active', 'suspended', 'expired') NOT NULL DEFAULT 'active',
  license_key VARCHAR(64) NOT NULL UNIQUE,
  store_id VARCHAR(80) NOT NULL UNIQUE,
  sync_secret VARCHAR(80) NOT NULL,
  machine_id VARCHAR(128) DEFAULT NULL,
  max_terminals INT NOT NULL DEFAULT 1,
  monthly_price DECIMAL(10,2) NOT NULL DEFAULT 999.00,
  features_json TEXT DEFAULT NULL,
  suspend_reason VARCHAR(255) DEFAULT NULL,
  expires_at DATETIME NOT NULL,
  app_version VARCHAR(32) DEFAULT NULL,
  orders_today INT NOT NULL DEFAULT 0,
  sales_today DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  last_seen_at DATETIME DEFAULT NULL,
  notes TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS demo_leads (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  business_name VARCHAR(190) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  city VARCHAR(100) DEFAULT '',
  outlet_type VARCHAR(80) DEFAULT 'Restaurant',
  message TEXT DEFAULT NULL,
  stage ENUM('new', 'demo_scheduled', 'trial_active', 'converted', 'lost') NOT NULL DEFAULT 'new',
  assigned_to VARCHAR(190) DEFAULT '',
  notes TEXT DEFAULT NULL,
  converted_cafe_id VARCHAR(64) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS b2b_invoices (
  id VARCHAR(64) PRIMARY KEY,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  cafe_id VARCHAR(64) NOT NULL,
  cafe_name VARCHAR(190) NOT NULL,
  plan VARCHAR(40) NOT NULL,
  period_days INT NOT NULL DEFAULT 30,
  amount DECIMAL(10,2) NOT NULL,
  gst_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(10,2) NOT NULL,
  payment_method VARCHAR(40) NOT NULL DEFAULT 'upi',
  status ENUM('paid', 'pending') NOT NULL DEFAULT 'paid',
  notes TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id VARCHAR(64) PRIMARY KEY,
  cafe_id VARCHAR(64) DEFAULT NULL,
  license_key VARCHAR(64) DEFAULT NULL,
  cafe_name VARCHAR(190) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  priority ENUM('low', 'medium', 'high', 'urgent') NOT NULL DEFAULT 'medium',
  status ENUM('open', 'in_progress', 'resolved') NOT NULL DEFAULT 'open',
  app_version VARCHAR(32) DEFAULT NULL,
  admin_reply TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS broadcast_announcements (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(190) NOT NULL,
  message TEXT NOT NULL,
  target_plan VARCHAR(40) NOT NULL DEFAULT 'all',
  severity ENUM('info', 'warning', 'update') NOT NULL DEFAULT 'info',
  latest_version VARCHAR(32) DEFAULT NULL,
  force_update TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  admin_email VARCHAR(190) NOT NULL,
  admin_role VARCHAR(40) NOT NULL DEFAULT 'founder',
  action VARCHAR(120) NOT NULL,
  target_type VARCHAR(60) NOT NULL,
  target_id VARCHAR(80) DEFAULT NULL,
  details TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
