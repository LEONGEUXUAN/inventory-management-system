-- =========================================================
-- Initial Seed Data for Testing & Demo
-- Demo credentials: admin / admin123 and staff / staff123
-- =========================================================

USE ims_db;

INSERT INTO Users (UserID, Username, PasswordHash, Role, Status) VALUES
('U001', 'admin', '$2a$10$td1vyNFjCYFQq2s1SR6UmeSaZJeVGvwFQZTkc1.vDQDIIyG1WJtzK', 'Admin', 'Active'),
('U002', 'staff', '$2a$10$9UB4TQmUMYksvIknOt6G.uCMoobuFpACK9z3fnx2i970sFVhD881q', 'Staff', 'Active')
ON DUPLICATE KEY UPDATE
  Username = VALUES(Username),
  PasswordHash = VALUES(PasswordHash),
  Role = VALUES(Role),
  Status = VALUES(Status);

INSERT IGNORE INTO Suppliers (SupplierID, SupplierName, ContactPerson, Phone, Email, Address, Status) VALUES
('S001', 'Apex Logistics Sdn Bhd', 'Ahmad Razak', '+603-88214590', 'sales@apexlogistics.com.my', 'No. 12, Jalan Industri 3, 47100 Puchong, Selangor', 'Active'),
('S002', 'Nordic Components Sdn Bhd', 'Mei Ling', '+603-77102290', 'orders@nordiccomp.my', 'Lot 8, Taman Perindustrian, 40400 Shah Alam, Selangor', 'Active');

INSERT IGNORE INTO Goods (GoodsID, GoodsName, Category, MinimumStock, SupplierID, Status) VALUES
('G001', 'Laptop', 'Electronics', 20, 'S001', 'Active'),
('G002', 'USB-C Hub', 'Accessories', 15, 'S002', 'Active');

INSERT IGNORE INTO WarehouseLocation (LocationID, LocationName, LocationType, Capacity, X, Y, Width, Height) VALUES
('L001', 'Rack A01', 'Rack', 100, 1, 1, 4, 6),
('L002', 'Shelf B01', 'Shelf', 80, 6, 1, 4, 4);

INSERT IGNORE INTO GoodsLocation (GoodsID, LocationID, StoredQuantity) VALUES
('G001', 'L001', 50),
('G002', 'L002', 30);

INSERT IGNORE INTO StockTransaction (TransactionID, GoodsID, UserID, TransactionType, TransactionDate, Quantity, SourceLocationID, DestinationLocationID, Remarks) VALUES
('T001', 'G001', 'U001', 'Stock-in', '2026-11-20 10:00:00', 50, NULL, 'L001', 'Initial supplier stock delivery');

INSERT IGNORE INTO SupplierEvaluation (EvaluationID, SupplierID, TransactionID, UserID, QualityRating, DeliverySpeedRating, EvaluationDate) VALUES
('E001', 'S001', 'T001', 'U001', 5, 4, '2026-11-21 13:15:00');

INSERT IGNORE INTO Feedback (FeedbackID, UserID, Description, SubmittedDate, Status) VALUES
('F001', 'U002', 'Stock search filter is fast and easy to use.', '2026-11-24 09:30:00', 'Approved');
