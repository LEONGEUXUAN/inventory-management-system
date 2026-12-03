-- AMCS2194 | Step 02 of 03: Goods Checking & Management
-- Requires successful execution of 01_create_database.sql.
-- Fresh installation only. Creates the stockroom goods table and shared
-- Stockroom support tables. Allocation-dependent views are created in Step 03.
USE stockroom;

-- Compatibility table from the original Stockroom schema; the current team
-- login uses ims_db.Users instead. Retained unchanged for compatibility.
CREATE TABLE app_user (
    user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('Admin', 'Staff') NOT NULL DEFAULT 'Staff',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Goods details, stock quantity, safety classification, dimensions and image.
CREATE TABLE goods (
    goods_id VARCHAR(24) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(100) NOT NULL,

    -- Company-wide stock quantity and unit.
    total_qty BIGINT NOT NULL DEFAULT 0,
    unit VARCHAR(30) NOT NULL DEFAULT 'Unit',
    safety_status ENUM('Normal', 'Fragile', 'Flammable', 'Explosive', 'High value', 'Expired') NOT NULL DEFAULT 'Normal',
    low_stock_threshold BIGINT NULL,

    -- Physical dimensions used to estimate storage volume.
    length_cm DECIMAL(14, 8) NULL,
    width_cm DECIMAL(14, 8) NULL,
    height_cm DECIMAL(14, 8) NULL,
    image_data LONGTEXT NULL, -- existing browser data URL; may switch to file storage later
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CHECK (total_qty BETWEEN 0 AND 999999999),
    CHECK (low_stock_threshold IS NULL OR low_stock_threshold BETWEEN 0 AND 999999999),
    CHECK ((length_cm IS NULL AND width_cm IS NULL AND height_cm IS NULL)
        OR (length_cm IS NOT NULL AND width_cm IS NOT NULL AND height_cm IS NOT NULL
        AND length_cm BETWEEN 0.1 AND 100000 AND width_cm BETWEEN 0.1 AND 100000 AND height_cm BETWEEN 0.1 AND 100000)),
    INDEX idx_goods_name_category (name, category)
) ENGINE=InnoDB;

-- Shared ID sequences for Goods and Warehouse.
-- Preserve existing ID formats. Backend locks this row before allocating an ID.
CREATE TABLE id_sequence (
    entity VARCHAR(20) PRIMARY KEY,
    next_number BIGINT NOT NULL,
    CHECK (next_number > 0)
) ENGINE=InnoDB;
INSERT INTO id_sequence (entity, next_number) VALUES ('goods', 1), ('zone', 1), ('rack', 1);
