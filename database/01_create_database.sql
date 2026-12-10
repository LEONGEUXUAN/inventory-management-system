-- Fresh integration test only. Never import over an existing project database.
CREATE DATABASE ims_integration CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ims_integration;

CREATE TABLE Users (
  UserID        VARCHAR(4)   PRIMARY KEY,
  Username      VARCHAR(50)  NOT NULL UNIQUE,
  PasswordHash  VARCHAR(255) NOT NULL,
  Role          VARCHAR(20)  NOT NULL,
  AdminSlot TINYINT GENERATED ALWAYS AS (CASE WHEN Role='Admin' THEN 1 ELSE NULL END) STORED,
  CONSTRAINT chk_users_rbac_role CHECK (Role IN ('Admin', 'Manager', 'Staff')),
  UNIQUE KEY uq_users_single_admin (AdminSlot),
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive'))
) ENGINE=InnoDB;

CREATE TABLE Suppliers (
  SupplierID    VARCHAR(4)   PRIMARY KEY,
  SupplierName  VARCHAR(100) NOT NULL,
  ContactPerson VARCHAR(50)  NOT NULL,
  Phone         VARCHAR(20)  NOT NULL,
  Email         VARCHAR(100) NOT NULL,
  Address       VARCHAR(255) NOT NULL,
  Status        VARCHAR(20)  NOT NULL DEFAULT 'Active' CHECK (Status IN ('Active', 'Inactive')),
  CONSTRAINT uq_suppliers_name UNIQUE (SupplierName)
) ENGINE=InnoDB;
