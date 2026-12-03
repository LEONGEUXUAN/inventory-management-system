-- AMCS2194 Inventory Management System | Step 01 of 03
-- Team database structure and creation of the Goods/Warehouse database.
-- MySQL 8.0.16+. Fresh installation only: both databases must be new or empty.
-- Run the entire file, then goods_warehouse/02_goods_management.sql,
-- then goods_warehouse/03_warehouse_management.sql. Step 04 is optional.
-- Stop if any SQL statement fails. Never run on existing inventory data.
-- The team tables below are retained for compatibility; stockroom inventory
-- is not synchronized with these tables yet. See README before integration.

-- =========================================================
-- AMCS2194 Inventory Management System - Database Schema (3NF)
-- =========================================================

CREATE DATABASE IF NOT EXISTS ims_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ims_db;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS Users (
  UserID        VARCHAR(4)   PRIMARY KEY,
  Username      VARCHAR(50)  NOT NULL UNIQUE,
  PasswordHash  VARCHAR(255) NOT NULL,
  Role          VARCHAR(20)  NOT NULL,
  AdminSlot     TINYINT GENERATED ALWAYS AS (CASE WHEN Role='Admin' THEN 1 ELSE NULL END) STORED,
  CONSTRAINT chk_users_rbac_role CHECK (Role IN ('Admin', 'Manager', 'Staff')),
  UNIQUE KEY uq_users_single_admin (AdminSlot),
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive'))
);

-- 2. Suppliers Table
CREATE TABLE IF NOT EXISTS Suppliers (
  SupplierID    VARCHAR(4)   PRIMARY KEY,
  SupplierName  VARCHAR(100) NOT NULL,
  ContactPerson VARCHAR(50)  NOT NULL,
  Phone         VARCHAR(20)  NOT NULL,
  Email         VARCHAR(100) NOT NULL,
  Address       VARCHAR(255) NOT NULL,
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive'))
);

-- 3. Goods Table
CREATE TABLE IF NOT EXISTS Goods (
  GoodsID       VARCHAR(4)   PRIMARY KEY,
  GoodsName     VARCHAR(100) NOT NULL,
  Category      VARCHAR(50)  NOT NULL,
  MinimumStock  INT          NOT NULL DEFAULT 0 CHECK (MinimumStock >= 0),
  SupplierID    VARCHAR(4)   NOT NULL,
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive')),
  CONSTRAINT fk_goods_supplier
    FOREIGN KEY (SupplierID) REFERENCES Suppliers(SupplierID)
);

-- 4. WarehouseLocation Table
CREATE TABLE IF NOT EXISTS WarehouseLocation (
  LocationID    VARCHAR(4)   PRIMARY KEY,
  LocationName  VARCHAR(100) NOT NULL,
  LocationType  VARCHAR(50)  NOT NULL,
  Capacity      INT          NOT NULL CHECK (Capacity > 0),
  X             INT          NOT NULL CHECK (X >= 0),
  Y             INT          NOT NULL CHECK (Y >= 0),
  Width         INT          NOT NULL CHECK (Width > 0),
  Height        INT          NOT NULL CHECK (Height > 0)
);

-- 5. GoodsLocation Table (Composite PK)
CREATE TABLE IF NOT EXISTS GoodsLocation (
  GoodsID        VARCHAR(4) NOT NULL,
  LocationID     VARCHAR(4) NOT NULL,
  StoredQuantity INT        NOT NULL DEFAULT 0 CHECK (StoredQuantity >= 0),
  PRIMARY KEY (GoodsID, LocationID),
  CONSTRAINT fk_gl_goods
    FOREIGN KEY (GoodsID) REFERENCES Goods(GoodsID),
  CONSTRAINT fk_gl_location
    FOREIGN KEY (LocationID) REFERENCES WarehouseLocation(LocationID)
);

-- 6. StockTransaction Table
CREATE TABLE IF NOT EXISTS StockTransaction (
  TransactionID         VARCHAR(4)   PRIMARY KEY,
  GoodsID               VARCHAR(4)   NOT NULL,
  UserID                VARCHAR(4)   NOT NULL,
  TransactionType       VARCHAR(20)  NOT NULL CHECK (TransactionType IN ('Stock-in', 'Stock-out', 'Relocation')),
  TransactionDate       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Quantity              INT          NOT NULL CHECK (Quantity > 0),
  SourceLocationID      VARCHAR(4)   NULL,
  DestinationLocationID VARCHAR(4)   NULL,
  Remarks               VARCHAR(255) NULL,
  CONSTRAINT fk_tx_goods   FOREIGN KEY (GoodsID)               REFERENCES Goods(GoodsID),
  CONSTRAINT fk_tx_user    FOREIGN KEY (UserID)                REFERENCES Users(UserID),
  CONSTRAINT fk_tx_src_loc FOREIGN KEY (SourceLocationID)      REFERENCES WarehouseLocation(LocationID),
  CONSTRAINT fk_tx_dst_loc FOREIGN KEY (DestinationLocationID) REFERENCES WarehouseLocation(LocationID)
);

-- 7. SupplierEvaluation Table (Unique Feature: Supplier Performance Rating)
CREATE TABLE IF NOT EXISTS SupplierEvaluation (
  EvaluationID        VARCHAR(4) PRIMARY KEY,
  SupplierID          VARCHAR(4) NOT NULL,
  TransactionID       VARCHAR(4) NOT NULL UNIQUE,
  UserID              VARCHAR(4) NOT NULL,
  QualityRating       INT        NOT NULL CHECK (QualityRating BETWEEN 1 AND 5),
  DeliverySpeedRating INT        NOT NULL CHECK (DeliverySpeedRating BETWEEN 1 AND 5),
  EvaluationDate      DATETIME   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eval_supplier    FOREIGN KEY (SupplierID)    REFERENCES Suppliers(SupplierID),
  CONSTRAINT fk_eval_transaction FOREIGN KEY (TransactionID) REFERENCES StockTransaction(TransactionID),
  CONSTRAINT fk_eval_user        FOREIGN KEY (UserID)        REFERENCES Users(UserID)
);

-- 8. Report Table
CREATE TABLE IF NOT EXISTS Report (
  ReportID      VARCHAR(4)   PRIMARY KEY,
  UserID        VARCHAR(4)   NOT NULL,
  ReportType    VARCHAR(255) NOT NULL,
  GeneratedDate DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_report_user FOREIGN KEY (UserID) REFERENCES Users(UserID)
);

-- 9. Feedback Table
CREATE TABLE IF NOT EXISTS Feedback (
  FeedbackID    VARCHAR(4)   PRIMARY KEY,
  UserID        VARCHAR(4)   NOT NULL,
  Description   VARCHAR(255) NOT NULL,
  SubmittedDate DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Pending' CHECK (Status IN ('Pending', 'Approved', 'Denied')),
  CONSTRAINT fk_feedback_user FOREIGN KEY (UserID) REFERENCES Users(UserID)
);

-- Separate Goods and Warehouse database (temporary until team integration).
CREATE DATABASE IF NOT EXISTS stockroom CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
