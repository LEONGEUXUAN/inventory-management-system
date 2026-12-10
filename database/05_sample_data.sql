-- OPTIONAL Step 05: run once after Steps 01 through 04 succeed on a fresh test database.
-- Requires the initial empty Main warehouse (warehouse_id=1).
-- Do not run on an existing or previously populated database.
-- Demo logins: admin01 / Admin@1234, manager01 / Manager@1234,
-- staff_active_tx / Staff@1234, staff_inactive / Staff@1234 (inactive).
-- An Admin already created by setup:auth keeps their username and password.
USE ims_integration;
START TRANSACTION;

INSERT INTO Users (UserID, Username, PasswordHash, Role, Status)
SELECT 'U001', 'admin01', '$2a$10$Zvg7yvLg.YrnA8O2y1ueJec7MpKsmwcHprq6FeF.I8sC3sb.Jh1gy', 'Admin', 'Active'
WHERE NOT EXISTS (SELECT 1 FROM Users WHERE Role = 'Admin');
INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES
    ('U002', 'manager01', '$2a$10$MBgZki5JvwjU/9ReYBKpuuQNhJhodltfckDhPPleB2ylgmYnAPUJu', 'Manager', 'Active'),
    ('U003', 'staff_active_tx', '$2a$10$FdzX/3vlJPzVL1juFExTtuuSHE4/v.wT4LiOAdhaftZdnf2WMcrFm', 'Staff', 'Active'),
    ('U004', 'staff_inactive', '$2a$10$FdzX/3vlJPzVL1juFExTtuuSHE4/v.wT4LiOAdhaftZdnf2WMcrFm', 'Staff', 'Inactive');
SET @demo_admin_id = (SELECT UserID FROM Users WHERE Role = 'Admin');

INSERT INTO Suppliers (SupplierID, SupplierName, ContactPerson, Phone, Email, Address, Status) VALUES
    ('S001', 'Apex Logistics Sdn Bhd', 'Ahmad Razak', '+603-88214590', 'sales@apexlogistics.com.my', 'No. 12, Jalan Industri 3, 47100 Puchong, Selangor', 'Active'),
    ('S002', 'Nordic Components Sdn Bhd', 'Mei Ling', '+603-77102290', 'orders@nordiccomp.my', 'Lot 8, Taman Perindustrian, 40400 Shah Alam, Selangor', 'Active'),
    ('S003', 'Metro Tech Supply Sdn Bhd', 'Nurul Aina', '+603-77289100', 'contact@metrotech.com.my', '21, Jalan Teknologi, 47810 Petaling Jaya, Selangor', 'Active');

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
-- Quantities are final balances, including the receipts/issues below; do not apply them twice.
INSERT INTO goods (goods_id, name, total_qty, category, safety_status, low_stock_threshold) VALUES
    ('G001', 'Ball bearings', 120, 'Hardware', 'Normal', NULL),
    ('G002', 'Glass panels', 36, 'Materials', 'Fragile', NULL),
    ('G003', 'Machine gears', 64, 'Hardware', 'Normal', NULL),
    ('G004', 'Cleaning supplies', 8, 'Supplies', 'Normal', 8),
    ('G005', 'Electrical cables', 48, 'Electrical', 'Normal', NULL),
    ('G006', 'Steel bolts', 200, 'Hardware', 'Normal', NULL);
INSERT INTO goods (goods_id, name, total_qty, category, unit, safety_status, low_stock_threshold, supplier_id) VALUES
    ('G007', 'Laptop', 50, 'Electronics', 'Unit', 'High value', 20, 'S001'),
    ('G008', 'USB-C Hub', 30, 'Accessories', 'Unit', 'Normal', 15, 'S002'),
    ('G009', 'Barcode Thermal Labels', 80, 'Packaging', 'Box', 'Normal', 10, 'S001');
-- Demonstration measurements, not actual warehouse dimensions.
UPDATE rack SET length_cm=200,width_cm=250,level_height_cm=100;
UPDATE goods SET length_cm=10,width_cm=10,height_cm=10;
UPDATE goods SET length_cm=30,width_cm=20,height_cm=4 WHERE goods_id='G007';
UPDATE goods SET length_cm=12,width_cm=6,height_cm=2 WHERE goods_id='G008';
UPDATE goods SET length_cm=20,width_cm=10,height_cm=10 WHERE goods_id='G009';
UPDATE goods SET supplier_id='S001' WHERE goods_id='G001';
UPDATE goods SET supplier_id='S002' WHERE goods_id='G002';
INSERT INTO goods_location (goods_id, rack_id, level_no, qty) VALUES
    ('G001', 'R01', 1, 120),
    ('G002', 'R03', 2, 34),
    ('G002', 'R04', 2, 2),
    ('G003', 'R08', 1, 64),
    ('G004', 'R10', 2, 8),
    ('G005', 'R04', 1, 48),
    ('G006', 'R07', 1, 200),
    ('G007', 'R02', 1, 50),
    ('G008', 'R05', 1, 30),
    ('G009', 'R06', 1, 80);

-- G001 starts at 125 units; G002-G006 are opening stock. G007-G009 start at zero.
INSERT INTO stock_transaction
    (transaction_id, goods_id, recorded_by, supplier_id, origin, transaction_type, qty,
     from_rack_id, from_level_no, to_rack_id, to_level_no, remarks, created_at) VALUES
    ('T001', 'G007', @demo_admin_id, 'S001', 'Transaction', 'Stock-in', 50, NULL, NULL, 'R02', 1, 'Rated supplier delivery', '2026-11-20 10:00:00'),
    ('T002', 'G001', 'U003', NULL, 'Transaction', 'Stock-out', 5, 'R01', 1, NULL, NULL, 'Staff transaction dependency demo', '2026-11-21 11:00:00'),
    ('T003', 'G002', @demo_admin_id, NULL, 'Transaction', 'Transfer', 2, 'R03', 2, 'R04', 2, 'Demo rack transfer', '2026-11-22 12:00:00'),
    ('T004', 'G008', @demo_admin_id, 'S002', 'Transaction', 'Stock-in', 20, NULL, NULL, 'R05', 1, 'Low-rated supplier delivery', '2026-11-24 10:00:00'),
    ('T005', 'G009', @demo_admin_id, 'S001', 'Transaction', 'Stock-in', 80, NULL, NULL, 'R06', 1, 'Unrated supplier delivery', '2026-11-26 10:00:00'),
    ('T006', 'G008', @demo_admin_id, 'S002', 'Transaction', 'Stock-in', 10, NULL, NULL, 'R05', 1, 'Unrated delivery for low-rating supplier', '2026-11-27 10:00:00');

INSERT INTO SupplierEvaluation
    (EvaluationID, SupplierID, TransactionID, UserID, QualityRating, DeliverySpeedRating, EvaluationDate) VALUES
    ('E001', 'S001', 'T001', @demo_admin_id, 5, 4, '2026-11-21 13:15:00'),
    ('E002', 'S002', 'T004', @demo_admin_id, 1, 1, '2026-11-25 13:15:00');

INSERT INTO warehouse_audit (warehouse_id, warehouse_name, actor_id, actor_name, action, details) VALUES
    (1, 'Main warehouse', @demo_admin_id, (SELECT Username FROM Users WHERE UserID=@demo_admin_id), 'Stock movement',
     JSON_OBJECT('origin', 'Transaction', 'transactionIds', JSON_ARRAY('T001','T002','T003','T004','T005','T006')));

UPDATE id_sequence SET next_number=10 WHERE entity='goods';
UPDATE id_sequence SET next_number=3 WHERE entity='zone';
UPDATE id_sequence SET next_number=13 WHERE entity='rack';
UPDATE id_sequence SET next_number=7 WHERE entity='transaction';
COMMIT;
