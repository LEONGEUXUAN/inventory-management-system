-- AMCS2194 | Step 03 of 03: Warehouse Location Management
-- Requires successful execution of Steps 01 and 02.
-- Fresh installation only. Creates warehouse layout, storage allocations,
-- inventory/location/capacity views, warehouse audit and one empty warehouse.
USE ims_integration;

CREATE TABLE warehouse (
    warehouse_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    status ENUM('Active', 'Archived', 'Trash') NOT NULL DEFAULT 'Active',
    functional_areas JSON NULL,
    grid_columns SMALLINT NOT NULL DEFAULT 40,
    grid_rows SMALLINT NOT NULL DEFAULT 24,
    cell_metres DECIMAL(4, 2) NOT NULL DEFAULT 0.50,
    CHECK (grid_columns BETWEEN 4 AND 120),
    CHECK (grid_rows BETWEEN 3 AND 120),
    CHECK (cell_metres BETWEEN 0.10 AND 5.00)
) ENGINE=InnoDB;

-- Coordinates are logical map units (20 units = one grid cell), not cm.
CREATE TABLE zone (
    zone_id VARCHAR(24) PRIMARY KEY,
    warehouse_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,

    -- Position on the warehouse map (logical units).
    map_x INT NOT NULL,
    map_y INT NOT NULL,

    -- Footprint on the warehouse map (logical units).
    map_width INT NOT NULL,
    map_height INT NOT NULL,
    zone_type ENUM('General', 'Designated', 'Mixed') NOT NULL DEFAULT 'General',

    -- Goods handling classification.
    assigned_type ENUM('Normal', 'Fragile', 'Flammable', 'Explosive', 'High value', 'Expired') NULL,
    storage_type ENUM('Rack', 'Floor', 'Flexible') NOT NULL DEFAULT 'Rack',
    CONSTRAINT chk_stockroom_zone_classification_v2 CHECK ((zone_type IN ('General', 'Mixed') AND assigned_type IS NULL) OR (zone_type='Designated' AND assigned_type IS NOT NULL)),
    FOREIGN KEY (warehouse_id) REFERENCES warehouse(warehouse_id) ON DELETE RESTRICT,
    CHECK (map_x >= 0 AND map_y >= 0 AND map_width > 0 AND map_height > 0)
) ENGINE=InnoDB;

-- Rack uses the existing ID; no Rack Name. All levels share its physical dimensions.
CREATE TABLE rack (
    rack_id VARCHAR(24) PRIMARY KEY,
    zone_id VARCHAR(24) NOT NULL,

    -- Position on the warehouse map (logical units).
    map_x INT NOT NULL,
    map_y INT NOT NULL,

    -- Footprint on the warehouse map (logical units).
    map_width INT NOT NULL,
    map_height INT NOT NULL,

    -- Physical storage dimensions in centimetres.
    length_cm DECIMAL(14, 8) NULL,
    width_cm DECIMAL(14, 8) NULL,
    level_height_cm DECIMAL(14, 8) NULL,

    -- Goods handling classification.
    assigned_type ENUM('Normal', 'Fragile', 'Flammable', 'Explosive', 'High value', 'Expired') NULL,
    location_type ENUM('Rack', 'Floor') NOT NULL DEFAULT 'Rack',
    FOREIGN KEY (zone_id) REFERENCES zone(zone_id) ON DELETE RESTRICT,
    CHECK (map_x >= 0 AND map_y >= 0 AND map_width > 0 AND map_height > 0),
    CHECK ((length_cm IS NULL AND width_cm IS NULL AND level_height_cm IS NULL)
        OR (length_cm IS NOT NULL AND width_cm IS NOT NULL AND level_height_cm IS NOT NULL
        AND length_cm BETWEEN 0.1 AND 100000 AND width_cm BETWEEN 0.1 AND 100000
        AND level_height_cm BETWEEN 0.1 AND 100000))
) ENGINE=InnoDB;

CREATE TABLE rack_level (
    rack_id VARCHAR(24) NOT NULL,
    level_no SMALLINT NOT NULL,
    PRIMARY KEY (rack_id, level_no),
    FOREIGN KEY (rack_id) REFERENCES rack(rack_id) ON DELETE RESTRICT,
    CHECK (level_no BETWEEN 1 AND 20)
) ENGINE=InnoDB;

-- Allocation of goods to a rack/floor level; references goods from Step 02.
CREATE TABLE goods_location (
    goods_id VARCHAR(24) NOT NULL,
    rack_id VARCHAR(24) NOT NULL,
    level_no SMALLINT NOT NULL,
    qty BIGINT NOT NULL,
    PRIMARY KEY (goods_id, rack_id, level_no),
    FOREIGN KEY (goods_id) REFERENCES goods(goods_id) ON DELETE RESTRICT,
    FOREIGN KEY (rack_id, level_no) REFERENCES rack_level(rack_id, level_no) ON DELETE RESTRICT,
    CHECK (qty BETWEEN 1 AND 999999999),
    INDEX idx_location_rack (rack_id, level_no)
) ENGINE=InnoDB;

-- Views requiring the Goods and Warehouse tables (created here for FK/dependency order).
-- Unassigned quantity is calculated; never stored separately.
CREATE VIEW v_goods_stock AS
SELECT g.goods_id, g.name, g.category, g.total_qty, g.unit, g.safety_status,
       g.low_stock_threshold, g.is_active,
       COALESCE(a.allocated_qty, 0) AS allocated_qty,
       g.total_qty - COALESCE(a.allocated_qty, 0) AS unassigned_qty,
       CASE WHEN g.total_qty = 0 THEN 'Out of stock'
            WHEN g.low_stock_threshold IS NOT NULL AND g.total_qty <= g.low_stock_threshold THEN 'Low stock'
            ELSE 'In stock' END AS stock_status
FROM goods g
LEFT JOIN (SELECT goods_id, SUM(qty) AS allocated_qty FROM goods_location GROUP BY goods_id) a
ON a.goods_id = g.goods_id;

CREATE VIEW v_goods_locations AS
SELECT gl.goods_id, g.name AS goods_name, z.warehouse_id, z.zone_id, z.name AS zone_name,
       gl.rack_id, gl.level_no, gl.qty
FROM goods_location gl JOIN goods g ON g.goods_id=gl.goods_id
JOIN rack r ON r.rack_id=gl.rack_id JOIN zone z ON z.zone_id=r.zone_id;

-- Volume is an estimate, not a 3-D packing solution. NULL means unknown.
CREATE VIEW v_level_usage AS
SELECT rl.rack_id, rl.level_no,
       r.length_cm * r.width_cm * r.level_height_cm AS capacity_cm3,
       COALESCE(a.known_used_cm3, 0) AS known_used_cm3,
       COALESCE(a.unknown_goods, 0) AS unknown_goods
FROM rack_level rl JOIN rack r ON r.rack_id=rl.rack_id
LEFT JOIN (
    SELECT gl.rack_id, gl.level_no,
           SUM(gl.qty * g.length_cm * g.width_cm * g.height_cm) AS known_used_cm3,
           SUM(CASE WHEN g.length_cm IS NULL OR g.width_cm IS NULL OR g.height_cm IS NULL THEN 1 ELSE 0 END) AS unknown_goods
    FROM goods_location gl JOIN goods g ON g.goods_id=gl.goods_id
    GROUP BY gl.rack_id, gl.level_no
) a ON a.rack_id=rl.rack_id AND a.level_no=rl.level_no;

-- Cross-row constraints (allocated <= total, capacity, map collision) require
-- backend transactions and locking. CHECK cannot enforce cross-table sums.

CREATE TABLE IF NOT EXISTS warehouse_audit (
    audit_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    warehouse_id INT UNSIGNED NOT NULL,
    warehouse_name VARCHAR(100) NOT NULL,
    actor_id VARCHAR(64) NOT NULL,
    actor_name VARCHAR(100) NOT NULL,
    action VARCHAR(32) NOT NULL,
    details JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_warehouse_audit (warehouse_id, action)
) ENGINE=InnoDB;

-- Required initial warehouse (fresh installation only).
USE ims_integration;
INSERT INTO warehouse (warehouse_id, name, grid_columns, grid_rows, cell_metres)
VALUES (1, 'Main warehouse', 40, 24, 0.50);
-- No goods, zones, racks or allocations are inserted.
