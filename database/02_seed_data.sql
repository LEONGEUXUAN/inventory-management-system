-- =========================================================
-- Combined demo data for Auth, Users, Suppliers, and team modules
-- Matched to Test Cases (TC-U-01 ~ TC-U-10 & TC-S-01 ~ TC-S-10)
-- Demo credentials:
--   admin01          / Admin@1234 (Admin, Active)
--   staff01          / Staff@1234 (Staff, Active)
--   staff_active_tx  / Staff@1234 (Staff, Active, has linked transaction T002)
--   staff_inactive   / Staff@1234 (Staff, Inactive)
-- =========================================================

USE ims_db;

INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES
('U001', 'admin01', '$2a$10$gp3qquaTVUUsbUZiSmtuEeLO0a1wunH3BilKTaGVJnZcHfhiyBzR6', 'Admin', 'Active'),
('U002', 'staff01', '$2a$10$uP4qMrEN6V7MKC8VNl9X/ejHI/YDSyAVtXFMGTEcoVk81I0TIADvu', 'Staff', 'Active'),
('U003', 'staff_active_tx', '$2a$10$uP4qMrEN6V7MKC8VNl9X/ejHI/YDSyAVtXFMGTEcoVk81I0TIADvu', 'Staff', 'Active'),
('U004', 'staff_inactive', '$2a$10$uP4qMrEN6V7MKC8VNl9X/ejHI/YDSyAVtXFMGTEcoVk81I0TIADvu', 'Staff', 'Inactive')
ON DUPLICATE KEY UPDATE
  Username = VALUES(Username), PasswordHash = VALUES(PasswordHash),
  Role = VALUES(Role), Status = VALUES(Status);

INSERT INTO Suppliers (SupplierID, SupplierName, ContactPerson, Phone, Email, Address, Status) VALUES
('S001', 'Apex Logistics Sdn Bhd', 'Ahmad Razak', '+603-88214590', 'sales@apexlogistics.com.my', 'No. 12, Jalan Industri 3, 47100 Puchong, Selangor', 'Active'),
('S002', 'Nordic Components Sdn Bhd', 'Mei Ling', '+603-77102290', 'orders@nordiccomp.my', 'Lot 8, Taman Perindustrian, 40400 Shah Alam, Selangor', 'Active'),
('S003', 'Metro Tech Supply Sdn Bhd', 'Nurul Aina', '+603-77289100', 'contact@metrotech.com.my', '21, Jalan Teknologi, 47810 Petaling Jaya, Selangor', 'Active')
ON DUPLICATE KEY UPDATE
  SupplierName = VALUES(SupplierName), ContactPerson = VALUES(ContactPerson),
  Phone = VALUES(Phone), Email = VALUES(Email), Address = VALUES(Address), Status = VALUES(Status);

-- Shared Goods table: fill the legacy Supplier fields and the team module fields.
INSERT INTO Goods
  (goods_id, GoodsID, GoodsName, Category, MinimumStock, SupplierID, Status,
   name, total_qty, unit, safety_status, low_stock_threshold,
   length_cm, width_cm, height_cm, image_data, is_active)
VALUES
('G001', 'G001', 'Laptop', 'Electronics', 20, 'S001', 'Active', 'Laptop', 50, 'Unit', 'High value', 20, 30, 20, 4, NULL, TRUE),
('G002', 'G002', 'USB-C Hub', 'Accessories', 15, 'S002', 'Active', 'USB-C Hub', 30, 'Unit', 'Normal', 15, 12, 6, 2, NULL, TRUE),
('G003', 'G003', 'Barcode Thermal Labels', 'Packaging', 10, 'S001', 'Active', 'Barcode Thermal Labels', 80, 'Box', 'Normal', 10, 20, 10, 10, NULL, TRUE)
ON DUPLICATE KEY UPDATE
  GoodsID = VALUES(GoodsID), GoodsName = VALUES(GoodsName), Category = VALUES(Category),
  MinimumStock = VALUES(MinimumStock), SupplierID = VALUES(SupplierID), Status = VALUES(Status),
  name = VALUES(name), total_qty = VALUES(total_qty), unit = VALUES(unit),
  safety_status = VALUES(safety_status), low_stock_threshold = VALUES(low_stock_threshold),
  length_cm = VALUES(length_cm), width_cm = VALUES(width_cm), height_cm = VALUES(height_cm),
  image_data = VALUES(image_data), is_active = VALUES(is_active);

-- Original fixed-location data and SupplierEvaluation transaction.
INSERT INTO WarehouseLocation (LocationID, LocationName, LocationType, Capacity, X, Y, Width, Height) VALUES
('L001', 'Rack A01', 'Rack', 100, 1, 1, 4, 6),
('L002', 'Shelf B01', 'Shelf', 80, 6, 1, 4, 4)
ON DUPLICATE KEY UPDATE
  LocationName = VALUES(LocationName), LocationType = VALUES(LocationType), Capacity = VALUES(Capacity),
  X = VALUES(X), Y = VALUES(Y), Width = VALUES(Width), Height = VALUES(Height);

INSERT INTO GoodsLocation (GoodsID, LocationID, StoredQuantity) VALUES
('G001', 'L001', 50), ('G002', 'L002', 30), ('G003', 'L001', 80)
ON DUPLICATE KEY UPDATE StoredQuantity = VALUES(StoredQuantity);

INSERT INTO StockTransaction
  (TransactionID, GoodsID, UserID, TransactionType, TransactionDate, Quantity, SourceLocationID, DestinationLocationID, Remarks)
VALUES
('T001', 'G001', 'U001', 'Stock-in', '2026-11-20 10:00:00', 50, NULL, 'L001', 'Initial supplier stock delivery'),
('T004', 'G002', 'U001', 'Stock-in', '2026-11-24 10:00:00', 30, NULL, 'L002', 'Unrated supplier stock delivery for TC-S-09'),
('T005', 'G003', 'U001', 'Stock-in', '2026-11-26 10:00:00', 80, NULL, 'L001', 'Unrated supplier stock delivery for TC-S-08')
ON DUPLICATE KEY UPDATE
  GoodsID = VALUES(GoodsID), UserID = VALUES(UserID), TransactionType = VALUES(TransactionType),
  TransactionDate = VALUES(TransactionDate), Quantity = VALUES(Quantity),
  SourceLocationID = VALUES(SourceLocationID), DestinationLocationID = VALUES(DestinationLocationID), Remarks = VALUES(Remarks);

-- Keep T001 rated (for TC-S-10 duplicate check) and leave T004 unrated (so TC-S-09 can submit low score 1 & 1)
DELETE FROM SupplierEvaluation WHERE EvaluationID = 'E002';

INSERT INTO SupplierEvaluation
  (EvaluationID, SupplierID, TransactionID, UserID, QualityRating, DeliverySpeedRating, EvaluationDate)
VALUES
('E001', 'S001', 'T001', 'U001', 5, 4, '2026-11-21 13:15:00')
ON DUPLICATE KEY UPDATE
  SupplierID = VALUES(SupplierID), TransactionID = VALUES(TransactionID), UserID = VALUES(UserID),
  QualityRating = VALUES(QualityRating), DeliverySpeedRating = VALUES(DeliverySpeedRating), EvaluationDate = VALUES(EvaluationDate);

INSERT INTO Report (ReportID, UserID, ReportType, GeneratedDate) VALUES
('R001', 'U001', 'Inventory Stock & Alerts', '2026-11-26 12:00:00')
ON DUPLICATE KEY UPDATE UserID = VALUES(UserID), ReportType = VALUES(ReportType), GeneratedDate = VALUES(GeneratedDate);

-- Team warehouse layout (same geometry and IDs as the supplied demo dataset).
INSERT INTO warehouse (warehouse_id, name, grid_columns, grid_rows, cell_metres)
VALUES (1, 'Main warehouse', 40, 24, 0.50)
ON DUPLICATE KEY UPDATE name = VALUES(name), grid_columns = VALUES(grid_columns), grid_rows = VALUES(grid_rows), cell_metres = VALUES(cell_metres);

INSERT INTO zone (zone_id, warehouse_id, name, map_x, map_y, map_width, map_height) VALUES
('Z1', 1, 'Zone A', 20, 20, 360, 340), ('Z2', 1, 'Zone B', 420, 20, 360, 340)
ON DUPLICATE KEY UPDATE warehouse_id = VALUES(warehouse_id), name = VALUES(name), map_x = VALUES(map_x), map_y = VALUES(map_y), map_width = VALUES(map_width), map_height = VALUES(map_height);

INSERT INTO rack (rack_id, zone_id, map_x, map_y, map_width, map_height, length_cm, width_cm, level_height_cm) VALUES
('R01','Z1',40,60,80,100,100,60,40),('R02','Z1',160,60,80,100,100,60,40),('R03','Z1',280,60,80,100,100,60,40),
('R04','Z1',40,200,80,100,100,60,40),('R05','Z1',160,200,80,100,100,60,40),('R06','Z1',280,200,80,100,100,60,40),
('R07','Z2',440,60,80,100,100,60,40),('R08','Z2',560,60,80,100,100,60,40),('R09','Z2',680,60,80,100,100,60,40),
('R10','Z2',440,200,80,100,100,60,40),('R11','Z2',560,200,80,100,100,60,40),('R12','Z2',680,200,80,100,100,60,40)
ON DUPLICATE KEY UPDATE zone_id = VALUES(zone_id), map_x = VALUES(map_x), map_y = VALUES(map_y), map_width = VALUES(map_width), map_height = VALUES(map_height), length_cm = VALUES(length_cm), width_cm = VALUES(width_cm), level_height_cm = VALUES(level_height_cm);

INSERT IGNORE INTO rack_level (rack_id, level_no)
SELECT r.rack_id, levels.level_no
  FROM rack r
 CROSS JOIN (SELECT 1 AS level_no UNION ALL SELECT 2 UNION ALL SELECT 3) levels
;

INSERT INTO goods_location (goods_id, rack_id, level_no, qty) VALUES
('G001','R01',1,30), ('G002','R07',1,20), ('G003','R04',1,40)
ON DUPLICATE KEY UPDATE qty = VALUES(qty);

-- T002 is recorded_by U003 (staff_active_tx) so TC-U-10 Case B blocks deactivation.
INSERT INTO stock_transaction
  (transaction_id, goods_id, recorded_by, transaction_type, qty, from_rack_id, from_level_no, to_rack_id, to_level_no, remarks, created_at)
VALUES
('T001','G001','U001','Stock-in',20,NULL,NULL,'R01',1,'Demo stock receipt','2026-11-20 10:00:00'),
('T002','G001','U003','Stock-out',5,'R01',1,NULL,NULL,'Demo issue by staff_active_tx','2026-11-21 11:00:00'),
('T003','G002','U001','Transfer',2,'R07',1,'R08',1,'Demo rack transfer','2026-11-22 12:00:00')
ON DUPLICATE KEY UPDATE
  goods_id = VALUES(goods_id), recorded_by = VALUES(recorded_by), transaction_type = VALUES(transaction_type),
  qty = VALUES(qty), from_rack_id = VALUES(from_rack_id), from_level_no = VALUES(from_level_no),
  to_rack_id = VALUES(to_rack_id), to_level_no = VALUES(to_level_no), remarks = VALUES(remarks), created_at = VALUES(created_at);

INSERT INTO Feedback (feedback_id, FeedbackID, UserID, submitted_by, Description, SubmittedDate, submitted_at, Status) VALUES
('F001','F001','U003','U003','Stock search filter is fast and easy to use.','2026-11-24 09:30:00','2026-11-24 09:30:00','Approved')
ON DUPLICATE KEY UPDATE
  FeedbackID = VALUES(FeedbackID), UserID = VALUES(UserID), submitted_by = VALUES(submitted_by),
  Description = VALUES(Description), SubmittedDate = VALUES(SubmittedDate), submitted_at = VALUES(submitted_at), Status = VALUES(Status);

UPDATE id_sequence SET next_number = 4 WHERE entity = 'goods';
UPDATE id_sequence SET next_number = 3 WHERE entity = 'zone';
UPDATE id_sequence SET next_number = 13 WHERE entity = 'rack';
UPDATE id_sequence SET next_number = 4 WHERE entity = 'transaction';
UPDATE id_sequence SET next_number = 1 WHERE entity = 'report';
UPDATE id_sequence SET next_number = 2 WHERE entity = 'feedback';
UPDATE id_sequence SET next_number = 6 WHERE entity = 'legacy_transaction';
