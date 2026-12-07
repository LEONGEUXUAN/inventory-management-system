-- =========================================================
-- AMCS2194 Inventory Management System - Combined Schema
-- MySQL 8.0.16+; creates ims_db from an empty database.
-- =========================================================

CREATE DATABASE IF NOT EXISTS ims_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ims_db;

-- Core authentication tables
CREATE TABLE IF NOT EXISTS Users (
  UserID        VARCHAR(4)   PRIMARY KEY,
  Username      VARCHAR(50)  NOT NULL UNIQUE,
  PasswordHash  VARCHAR(255) NOT NULL,
  Role          VARCHAR(20)  NOT NULL CHECK (Role IN ('Admin', 'Staff')),
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive'))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Suppliers (
  SupplierID    VARCHAR(4)   PRIMARY KEY,
  SupplierName  VARCHAR(100) NOT NULL,
  ContactPerson VARCHAR(50)  NOT NULL,
  Phone         VARCHAR(20)  NOT NULL,
  Email         VARCHAR(100) NOT NULL,
  Address       VARCHAR(255) NOT NULL,
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive')),
  CONSTRAINT uq_suppliers_name UNIQUE (SupplierName)
) ENGINE=InnoDB;

-- Goods is a compatibility table: GoodsID/GoodsName/SupplierID support the
-- existing Supplier module, while snake_case columns support the team modules.
CREATE TABLE IF NOT EXISTS Goods (
  goods_id          VARCHAR(24) PRIMARY KEY,
  GoodsID           VARCHAR(24) NULL UNIQUE,
  GoodsName         VARCHAR(100) NULL,
  Category          VARCHAR(100) NULL,
  MinimumStock      INT NOT NULL DEFAULT 0 CHECK (MinimumStock >= 0),
  SupplierID        VARCHAR(4) NULL,
  Status            VARCHAR(20) NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive')),
  name              VARCHAR(100) NOT NULL,
  total_qty         BIGINT NOT NULL DEFAULT 0,
  unit              VARCHAR(30) NOT NULL DEFAULT 'Unit',
  safety_status     ENUM('Normal','Fragile','Flammable','Explosive','High value','Expired') NOT NULL DEFAULT 'Normal',
  low_stock_threshold BIGINT NULL,
  length_cm         DECIMAL(14,8) NULL,
  width_cm          DECIMAL(14,8) NULL,
  height_cm         DECIMAL(14,8) NULL,
  image_data        LONGTEXT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_goods_supplier FOREIGN KEY (SupplierID) REFERENCES Suppliers(SupplierID),
  CONSTRAINT chk_goods_stock CHECK (total_qty BETWEEN 0 AND 999999999),
  CONSTRAINT chk_goods_threshold CHECK (low_stock_threshold IS NULL OR low_stock_threshold BETWEEN 0 AND 999999999),
  CONSTRAINT chk_goods_dimensions CHECK (
    (length_cm IS NULL AND width_cm IS NULL AND height_cm IS NULL)
    OR (length_cm IS NOT NULL AND width_cm IS NOT NULL AND height_cm IS NOT NULL
      AND length_cm BETWEEN 0.1 AND 100000
      AND width_cm BETWEEN 0.1 AND 100000
      AND height_cm BETWEEN 0.1 AND 100000)
  ),
  INDEX idx_goods_name_category (name, Category),
  INDEX idx_goods_supplier (SupplierID)
) ENGINE=InnoDB;

-- Original fixed-location tables remain available for SupplierEvaluation and
-- earlier project records. Team Warehouse uses warehouse/zone/rack below.
CREATE TABLE IF NOT EXISTS WarehouseLocation (
  LocationID   VARCHAR(4) PRIMARY KEY,
  LocationName VARCHAR(100) NOT NULL,
  LocationType VARCHAR(50) NOT NULL,
  Capacity     INT NOT NULL CHECK (Capacity > 0),
  X            INT NOT NULL CHECK (X >= 0),
  Y            INT NOT NULL CHECK (Y >= 0),
  Width        INT NOT NULL CHECK (Width > 0),
  Height       INT NOT NULL CHECK (Height > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS GoodsLocation (
  GoodsID        VARCHAR(24) NOT NULL,
  LocationID     VARCHAR(4) NOT NULL,
  StoredQuantity INT NOT NULL DEFAULT 0 CHECK (StoredQuantity >= 0),
  PRIMARY KEY (GoodsID, LocationID),
  CONSTRAINT fk_gl_legacy_goods FOREIGN KEY (GoodsID) REFERENCES Goods(GoodsID),
  CONSTRAINT fk_gl_legacy_location FOREIGN KEY (LocationID) REFERENCES WarehouseLocation(LocationID)
) ENGINE=InnoDB;

-- Original StockTransaction remains the SupplierEvaluation source of record.
CREATE TABLE IF NOT EXISTS StockTransaction (
  TransactionID         VARCHAR(4) PRIMARY KEY,
  GoodsID               VARCHAR(24) NOT NULL,
  UserID                VARCHAR(4) NOT NULL,
  TransactionType       VARCHAR(20) NOT NULL CHECK (TransactionType IN ('Stock-in', 'Stock-out', 'Relocation')),
  TransactionDate       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Quantity              INT NOT NULL CHECK (Quantity > 0),
  SourceLocationID      VARCHAR(4) NULL,
  DestinationLocationID VARCHAR(4) NULL,
  Remarks               VARCHAR(255) NULL,
  CONSTRAINT fk_tx_goods FOREIGN KEY (GoodsID) REFERENCES Goods(GoodsID),
  CONSTRAINT fk_tx_user FOREIGN KEY (UserID) REFERENCES Users(UserID),
  CONSTRAINT fk_tx_src_loc FOREIGN KEY (SourceLocationID) REFERENCES WarehouseLocation(LocationID),
  CONSTRAINT fk_tx_dst_loc FOREIGN KEY (DestinationLocationID) REFERENCES WarehouseLocation(LocationID)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS SupplierEvaluation (
  EvaluationID        VARCHAR(4) PRIMARY KEY,
  SupplierID          VARCHAR(4) NOT NULL,
  TransactionID       VARCHAR(4) NOT NULL UNIQUE,
  UserID              VARCHAR(4) NOT NULL,
  QualityRating       INT NOT NULL CHECK (QualityRating BETWEEN 1 AND 5),
  DeliverySpeedRating INT NOT NULL CHECK (DeliverySpeedRating BETWEEN 1 AND 5),
  EvaluationDate      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eval_supplier FOREIGN KEY (SupplierID) REFERENCES Suppliers(SupplierID),
  CONSTRAINT fk_eval_transaction FOREIGN KEY (TransactionID) REFERENCES StockTransaction(TransactionID),
  CONSTRAINT fk_eval_user FOREIGN KEY (UserID) REFERENCES Users(UserID)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS Report (
  ReportID      VARCHAR(4) PRIMARY KEY,
  UserID        VARCHAR(4) NOT NULL,
  ReportType    VARCHAR(255) NOT NULL,
  GeneratedDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_report_user FOREIGN KEY (UserID) REFERENCES Users(UserID)
) ENGINE=InnoDB;

-- Feedback keeps the legacy user/report columns and exposes the team module's
-- snake_case names in the same table (MySQL table names are case-insensitive).
CREATE TABLE IF NOT EXISTS Feedback (
  feedback_id  VARCHAR(24) PRIMARY KEY,
  FeedbackID   VARCHAR(24) NULL UNIQUE,
  UserID       VARCHAR(4) NULL,
  submitted_by VARCHAR(100) NOT NULL,
  Description  VARCHAR(255) NOT NULL,
  SubmittedDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Status       ENUM('Pending', 'Approved', 'Denied') NOT NULL DEFAULT 'Pending',
  CONSTRAINT fk_feedback_user FOREIGN KEY (UserID) REFERENCES Users(UserID),
  CONSTRAINT chk_feedback_submitted_by CHECK (CHAR_LENGTH(TRIM(submitted_by)) > 0),
  CONSTRAINT chk_feedback_description CHECK (CHAR_LENGTH(TRIM(Description)) > 0),
  INDEX idx_feedback_status (Status),
  INDEX idx_feedback_submitted (submitted_at)
) ENGINE=InnoDB;

-- Teammate warehouse planning model
CREATE TABLE IF NOT EXISTS warehouse (
  warehouse_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  grid_columns SMALLINT NOT NULL DEFAULT 40,
  grid_rows SMALLINT NOT NULL DEFAULT 24,
  cell_metres DECIMAL(4,2) NOT NULL DEFAULT 0.50,
  CHECK (grid_columns BETWEEN 4 AND 120),
  CHECK (grid_rows BETWEEN 3 AND 120),
  CHECK (cell_metres BETWEEN 0.10 AND 5.00)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zone (
  zone_id VARCHAR(24) PRIMARY KEY,
  warehouse_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  map_x INT NOT NULL,
  map_y INT NOT NULL,
  map_width INT NOT NULL,
  map_height INT NOT NULL,
  FOREIGN KEY (warehouse_id) REFERENCES warehouse(warehouse_id) ON DELETE RESTRICT,
  CHECK (map_x >= 0 AND map_y >= 0 AND map_width > 0 AND map_height > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rack (
  rack_id VARCHAR(24) PRIMARY KEY,
  zone_id VARCHAR(24) NOT NULL,
  map_x INT NOT NULL,
  map_y INT NOT NULL,
  map_width INT NOT NULL,
  map_height INT NOT NULL,
  length_cm DECIMAL(14,8) NULL,
  width_cm DECIMAL(14,8) NULL,
  level_height_cm DECIMAL(14,8) NULL,
  FOREIGN KEY (zone_id) REFERENCES zone(zone_id) ON DELETE RESTRICT,
  CHECK (map_x >= 0 AND map_y >= 0 AND map_width > 0 AND map_height > 0),
  CHECK (
    (length_cm IS NULL AND width_cm IS NULL AND level_height_cm IS NULL)
    OR (length_cm IS NOT NULL AND width_cm IS NOT NULL AND level_height_cm IS NOT NULL
      AND length_cm BETWEEN 0.1 AND 100000
      AND width_cm BETWEEN 0.1 AND 100000
      AND level_height_cm BETWEEN 0.1 AND 100000)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rack_level (
  rack_id VARCHAR(24) NOT NULL,
  level_no SMALLINT NOT NULL,
  PRIMARY KEY (rack_id, level_no),
  FOREIGN KEY (rack_id) REFERENCES rack(rack_id) ON DELETE RESTRICT,
  CHECK (level_no BETWEEN 1 AND 20)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS goods_location (
  goods_id VARCHAR(24) NOT NULL,
  rack_id VARCHAR(24) NOT NULL,
  level_no SMALLINT NOT NULL,
  qty BIGINT NOT NULL,
  PRIMARY KEY (goods_id, rack_id, level_no),
  FOREIGN KEY (goods_id) REFERENCES Goods(goods_id) ON DELETE RESTRICT,
  FOREIGN KEY (rack_id, level_no) REFERENCES rack_level(rack_id, level_no) ON DELETE RESTRICT,
  CHECK (qty BETWEEN 1 AND 999999999),
  INDEX idx_location_rack (rack_id, level_no)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS id_sequence (
  entity VARCHAR(20) PRIMARY KEY,
  next_number BIGINT NOT NULL,
  CHECK (next_number > 0)
) ENGINE=InnoDB;

INSERT INTO id_sequence (entity, next_number) VALUES ('goods', 1), ('zone', 1), ('rack', 1)
ON DUPLICATE KEY UPDATE entity = VALUES(entity);

CREATE OR REPLACE VIEW v_goods_stock AS
SELECT g.goods_id, g.name, g.Category AS category, g.total_qty, g.unit, g.safety_status,
       g.low_stock_threshold, g.is_active,
       COALESCE(a.allocated_qty, 0) AS allocated_qty,
       g.total_qty - COALESCE(a.allocated_qty, 0) AS unassigned_qty,
       CASE WHEN g.total_qty = 0 THEN 'Out of stock'
            WHEN g.low_stock_threshold IS NOT NULL AND g.total_qty <= g.low_stock_threshold THEN 'Low stock'
            ELSE 'In stock' END AS stock_status
  FROM Goods g
  LEFT JOIN (SELECT goods_id, SUM(qty) AS allocated_qty FROM goods_location GROUP BY goods_id) a
    ON a.goods_id = g.goods_id;

CREATE OR REPLACE VIEW v_goods_locations AS
SELECT gl.goods_id, g.name AS goods_name, z.warehouse_id, z.zone_id, z.name AS zone_name,
       gl.rack_id, gl.level_no, gl.qty
  FROM goods_location gl
  JOIN Goods g ON g.goods_id = gl.goods_id
  JOIN rack r ON r.rack_id = gl.rack_id
  JOIN zone z ON z.zone_id = r.zone_id;

CREATE OR REPLACE VIEW v_level_usage AS
SELECT rl.rack_id, rl.level_no,
       r.length_cm * r.width_cm * r.level_height_cm AS capacity_cm3,
       COALESCE(a.known_used_cm3, 0) AS known_used_cm3,
       COALESCE(a.unknown_goods, 0) AS unknown_goods
  FROM rack_level rl
  JOIN rack r ON r.rack_id = rl.rack_id
  LEFT JOIN (
    SELECT gl.rack_id, gl.level_no,
           SUM(gl.qty * g.length_cm * g.width_cm * g.height_cm) AS known_used_cm3,
           SUM(CASE WHEN g.length_cm IS NULL OR g.width_cm IS NULL OR g.height_cm IS NULL THEN 1 ELSE 0 END) AS unknown_goods
      FROM goods_location gl
      JOIN Goods g ON g.goods_id = gl.goods_id
     GROUP BY gl.rack_id, gl.level_no
  ) a ON a.rack_id = rl.rack_id AND a.level_no = rl.level_no;

-- Teammate transaction and analytics tables
CREATE TABLE IF NOT EXISTS stock_transaction (
  transaction_id VARCHAR(24) PRIMARY KEY,
  goods_id VARCHAR(24) NOT NULL,
  recorded_by VARCHAR(100) NOT NULL,
  transaction_type ENUM('Stock-in', 'Stock-out', 'Transfer') NOT NULL,
  qty BIGINT NOT NULL,
  from_rack_id VARCHAR(24) NULL,
  from_level_no SMALLINT NULL,
  to_rack_id VARCHAR(24) NULL,
  to_level_no SMALLINT NULL,
  remarks VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (goods_id) REFERENCES Goods(goods_id) ON DELETE RESTRICT,
  CHECK (qty BETWEEN 1 AND 999999999),
  CHECK ((from_rack_id IS NULL AND from_level_no IS NULL) OR (from_rack_id IS NOT NULL AND from_level_no IS NOT NULL AND from_level_no BETWEEN 1 AND 20)),
  CHECK ((to_rack_id IS NULL AND to_level_no IS NULL) OR (to_rack_id IS NOT NULL AND to_level_no IS NOT NULL AND to_level_no BETWEEN 1 AND 20)),
  INDEX idx_tx_goods_time (goods_id, created_at),
  INDEX idx_tx_type_time (transaction_type, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS report_log (
  report_id VARCHAR(24) PRIMARY KEY,
  generated_by VARCHAR(100) NOT NULL,
  report_type VARCHAR(100) NOT NULL,
  sort_by VARCHAR(60) NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_report_generated (generated_at)
) ENGINE=InnoDB;

INSERT INTO id_sequence (entity, next_number) VALUES ('transaction', 1), ('report', 1), ('feedback', 1), ('legacy_transaction', 1)
ON DUPLICATE KEY UPDATE entity = VALUES(entity);
