-- =========================================================
-- Initial Seed Data for Testing & Demo
-- Demo credentials: admin / admin123 and staff / staff123
-- =========================================================

USE ims_db;

INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES
('U001', 'admin', '$2a$10$td1vyNFjCYFQq2s1SR6UmeSaZJeVGvwFQZTkc1.vDQDIIyG1WJtzK', 'Admin', 'Active'),
('U002', 'staff', '$2a$10$9UB4TQmUMYksvIknOt6G.uCMoobuFpACK9z3fnx2i970sFVhD881q', 'Staff', 'Active'),
('U003', 'staff_free', '$2a$10$9UB4TQmUMYksvIknOt6G.uCMoobuFpACK9z3fnx2i970sFVhD881q', 'Staff', 'Active'),
('U004', 'staff_inactive', '$2a$10$9UB4TQmUMYksvIknOt6G.uCMoobuFpACK9z3fnx2i970sFVhD881q', 'Staff', 'Inactive')
ON DUPLICATE KEY UPDATE
  Username = VALUES(Username),
  PasswordHash = VALUES(PasswordHash),
  Role = VALUES(Role),
  Status = VALUES(Status);

INSERT INTO Suppliers (SupplierID, SupplierName, ContactPerson, Phone, Email, Address, Status) VALUES
('S001', 'Apex Logistics Sdn Bhd', 'Ahmad Razak', '+603-88214590', 'sales@apexlogistics.com.my', 'No. 12, Jalan Industri 3, 47100 Puchong, Selangor', 'Active'),
('S002', 'Nordic Components Sdn Bhd', 'Mei Ling', '+603-77102290', 'orders@nordiccomp.my', 'Lot 8, Taman Perindustrian, 40400 Shah Alam, Selangor', 'Active'),
('S003', 'Metro Tech Supply Sdn Bhd', 'Nurul Aina', '+603-77289100', 'contact@metrotech.com.my', '21, Jalan Teknologi, 47810 Petaling Jaya, Selangor', 'Active')
ON DUPLICATE KEY UPDATE
  SupplierName = VALUES(SupplierName),
  ContactPerson = VALUES(ContactPerson),
  Phone = VALUES(Phone),
  Email = VALUES(Email),
  Address = VALUES(Address),
  Status = VALUES(Status);

INSERT INTO Goods (GoodsID, GoodsName, Category, MinimumStock, SupplierID, Status) VALUES
('G001', 'Laptop', 'Electronics', 20, 'S001', 'Active'),
('G002', 'USB-C Hub', 'Accessories', 15, 'S002', 'Active'),
('G003', 'Barcode Thermal Labels', 'Packaging', 10, 'S001', 'Active')
ON DUPLICATE KEY UPDATE
  GoodsName = VALUES(GoodsName),
  Category = VALUES(Category),
  MinimumStock = VALUES(MinimumStock),
  SupplierID = VALUES(SupplierID),
  Status = VALUES(Status);

INSERT INTO WarehouseLocation (LocationID, LocationName, LocationType, Capacity, X, Y, Width, Height) VALUES
('L001', 'Rack A01', 'Rack', 100, 1, 1, 4, 6),
('L002', 'Shelf B01', 'Shelf', 80, 6, 1, 4, 4)
ON DUPLICATE KEY UPDATE
  LocationName = VALUES(LocationName),
  LocationType = VALUES(LocationType),
  Capacity = VALUES(Capacity),
  X = VALUES(X),
  Y = VALUES(Y),
  Width = VALUES(Width),
  Height = VALUES(Height);

INSERT INTO GoodsLocation (GoodsID, LocationID, StoredQuantity) VALUES
('G001', 'L001', 50),
('G002', 'L002', 30),
('G003', 'L001', 80)
ON DUPLICATE KEY UPDATE
  StoredQuantity = VALUES(StoredQuantity);

-- T001 is already rated. T002 and T003 remain unrated for the live evaluation demo.
-- T004 has a low evaluation so the < 2.0 warning can be demonstrated for S002.
INSERT INTO StockTransaction
  (TransactionID, GoodsID, UserID, TransactionType, TransactionDate, Quantity, SourceLocationID, DestinationLocationID, Remarks)
VALUES
('T001', 'G001', 'U001', 'Stock-in', '2026-11-20 10:00:00', 50, NULL, 'L001', 'Initial supplier stock delivery'),
('T002', 'G003', 'U002', 'Stock-in', '2026-11-22 10:30:00', 80, NULL, 'L001', 'Completed labels delivery awaiting evaluation'),
('T003', 'G002', 'U002', 'Stock-in', '2026-11-23 14:00:00', 30, NULL, 'L002', 'Completed USB-C hub delivery awaiting evaluation'),
('T004', 'G002', 'U002', 'Stock-in', '2026-11-24 09:15:00', 20, NULL, 'L002', 'Completed delivery with low quality score')
ON DUPLICATE KEY UPDATE
  GoodsID = VALUES(GoodsID),
  UserID = VALUES(UserID),
  TransactionType = VALUES(TransactionType),
  TransactionDate = VALUES(TransactionDate),
  Quantity = VALUES(Quantity),
  SourceLocationID = VALUES(SourceLocationID),
  DestinationLocationID = VALUES(DestinationLocationID),
  Remarks = VALUES(Remarks);

INSERT INTO SupplierEvaluation
  (EvaluationID, SupplierID, TransactionID, UserID, QualityRating, DeliverySpeedRating, EvaluationDate)
VALUES
('E001', 'S001', 'T001', 'U001', 5, 4, '2026-11-21 13:15:00'),
('E002', 'S002', 'T004', 'U001', 1, 1, '2026-11-25 11:00:00')
ON DUPLICATE KEY UPDATE
  SupplierID = VALUES(SupplierID),
  TransactionID = VALUES(TransactionID),
  UserID = VALUES(UserID),
  QualityRating = VALUES(QualityRating),
  DeliverySpeedRating = VALUES(DeliverySpeedRating),
  EvaluationDate = VALUES(EvaluationDate);

INSERT INTO Feedback (FeedbackID, UserID, Description, SubmittedDate, Status) VALUES
('F001', 'U003', 'Stock search filter is fast and easy to use.', '2026-11-24 09:30:00', 'Approved')
ON DUPLICATE KEY UPDATE
  UserID = VALUES(UserID),
  Description = VALUES(Description),
  SubmittedDate = VALUES(SubmittedDate),
  Status = VALUES(Status);
