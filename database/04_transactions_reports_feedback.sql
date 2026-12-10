-- Fresh integration test only. Never import over an existing project database.
USE ims_integration;

CREATE TABLE stock_transaction (
  transaction_id VARCHAR(24) PRIMARY KEY,
  goods_id VARCHAR(24) NOT NULL,
  recorded_by VARCHAR(4) NOT NULL,
  supplier_id VARCHAR(4) NULL,
  FOREIGN KEY (recorded_by) REFERENCES Users(UserID),
  FOREIGN KEY (supplier_id) REFERENCES Suppliers(SupplierID),
  origin ENUM('Transaction','Warehouse','Goods') NOT NULL DEFAULT 'Transaction',
  transaction_type ENUM('Stock-in', 'Stock-out', 'Transfer') NOT NULL,
  qty BIGINT NOT NULL,
  from_rack_id VARCHAR(24) NULL,
  from_level_no SMALLINT NULL,
  to_rack_id VARCHAR(24) NULL,
  to_level_no SMALLINT NULL,
  remarks VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (goods_id) REFERENCES goods(goods_id) ON DELETE RESTRICT,
  CHECK (qty BETWEEN 1 AND 999999999),
  CHECK ((from_rack_id IS NULL AND from_level_no IS NULL) OR (from_rack_id IS NOT NULL AND from_level_no IS NOT NULL AND from_level_no BETWEEN 1 AND 20)),
  CHECK ((to_rack_id IS NULL AND to_level_no IS NULL) OR (to_rack_id IS NOT NULL AND to_level_no IS NOT NULL AND to_level_no BETWEEN 1 AND 20)),
  INDEX idx_tx_goods_time (goods_id, created_at),
  INDEX idx_tx_type_time (transaction_type, created_at)
) ENGINE=InnoDB;

CREATE TABLE SupplierEvaluation (
  EvaluationID        VARCHAR(4) PRIMARY KEY,
  SupplierID          VARCHAR(4) NOT NULL,
  TransactionID       VARCHAR(24) NOT NULL UNIQUE,
  UserID              VARCHAR(4) NOT NULL,
  QualityRating       INT NOT NULL CHECK (QualityRating BETWEEN 1 AND 5),
  DeliverySpeedRating INT NOT NULL CHECK (DeliverySpeedRating BETWEEN 1 AND 5),
  EvaluationDate      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eval_supplier FOREIGN KEY (SupplierID) REFERENCES Suppliers(SupplierID),
  CONSTRAINT fk_eval_transaction FOREIGN KEY (TransactionID) REFERENCES stock_transaction(transaction_id),
  CONSTRAINT fk_eval_user FOREIGN KEY (UserID) REFERENCES Users(UserID)
) ENGINE=InnoDB;

CREATE TABLE report_log (
  report_id VARCHAR(24) PRIMARY KEY,
  generated_by VARCHAR(100) NOT NULL,
  report_type VARCHAR(100) NOT NULL,
  sort_by VARCHAR(60) NOT NULL,
  row_count INT NOT NULL DEFAULT 0,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_report_generated (generated_at)
) ENGINE=InnoDB;

CREATE TABLE feedback (
  feedback_id  VARCHAR(24) PRIMARY KEY,
  UserID       VARCHAR(4) NOT NULL,
  submitted_by VARCHAR(100) NOT NULL,
  description  VARCHAR(255) NOT NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status       ENUM('Pending', 'Approved', 'Denied') NOT NULL DEFAULT 'Pending',
  CONSTRAINT fk_feedback_user FOREIGN KEY (UserID) REFERENCES Users(UserID),
  CONSTRAINT chk_feedback_submitted_by CHECK (CHAR_LENGTH(TRIM(submitted_by)) > 0),
  CONSTRAINT chk_feedback_description CHECK (CHAR_LENGTH(TRIM(Description)) > 0),
  INDEX idx_feedback_status (Status),
  INDEX idx_feedback_submitted (submitted_at)
) ENGINE=InnoDB;
