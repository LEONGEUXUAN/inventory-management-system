-- OPTIONAL Step 04: run once after Steps 01, 02 and 03 succeed on a fresh test database.
-- Requires the initial empty Main warehouse (warehouse_id=1).
-- Do not run on an existing or previously populated database.
-- The team business tables remain empty; setup:auth creates the Admin.
USE stockroom;
START TRANSACTION;
INSERT INTO zone (zone_id, warehouse_id, name, map_x, map_y, map_width, map_height) VALUES
    ('Z1', 1, 'Zone A', 20, 20, 360, 340),
    ('Z2', 1, 'Zone B', 420, 20, 360, 340);
INSERT INTO rack (rack_id, zone_id, map_x, map_y, map_width, map_height) VALUES
    ('R01', 'Z1', 40, 60, 80, 100),
    ('R02', 'Z1', 160, 60, 80, 100),
    ('R03', 'Z1', 280, 60, 80, 100),
    ('R04', 'Z1', 40, 200, 80, 100),
    ('R05', 'Z1', 160, 200, 80, 100),
    ('R06', 'Z1', 280, 200, 80, 100),
    ('R07', 'Z2', 440, 60, 80, 100),
    ('R08', 'Z2', 560, 60, 80, 100),
    ('R09', 'Z2', 680, 60, 80, 100),
    ('R10', 'Z2', 440, 200, 80, 100),
    ('R11', 'Z2', 560, 200, 80, 100),
    ('R12', 'Z2', 680, 200, 80, 100);
INSERT INTO rack_level (rack_id, level_no)
SELECT r.rack_id, n.level_no FROM rack r CROSS JOIN
    (SELECT 1 AS level_no UNION ALL SELECT 2 UNION ALL SELECT 3) n;
-- Legacy dimensions are unknown, not guessed. The legacy Low stock flag becomes threshold 8.
INSERT INTO goods (goods_id, name, total_qty, category, safety_status, low_stock_threshold) VALUES
    ('G001', 'Ball bearings', 120, 'Hardware', 'Normal', NULL),
    ('G002', 'Glass panels', 36, 'Materials', 'Fragile', NULL),
    ('G003', 'Machine gears', 64, 'Hardware', 'Normal', NULL),
    ('G004', 'Cleaning supplies', 8, 'Supplies', 'Normal', 8),
    ('G005', 'Electrical cables', 48, 'Electrical', 'Normal', NULL),
    ('G006', 'Steel bolts', 200, 'Hardware', 'Normal', NULL);
INSERT INTO goods_location (goods_id, rack_id, level_no, qty) VALUES
    ('G001', 'R01', 1, 120),
    ('G002', 'R03', 2, 36),
    ('G003', 'R08', 1, 64),
    ('G004', 'R10', 2, 8),
    ('G005', 'R04', 1, 48),
    ('G006', 'R07', 1, 200);
UPDATE id_sequence SET next_number=7 WHERE entity='goods';
UPDATE id_sequence SET next_number=3 WHERE entity='zone';
UPDATE id_sequence SET next_number=13 WHERE entity='rack';
COMMIT;
