// Suppliers Controller — [Eu Xuan]
// Rules: Validate email/phone & duplicates; block deactivate if linked Goods exist;
// Performance Rating: rate completed unrated Stock-in order (1-5), warn if avg < 2.0.

exports.getSuppliers = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getSuppliers" });
  } catch (err) {
    next(err);
  }
};

exports.getSupplierById = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement getSupplierById" });
  } catch (err) {
    next(err);
  }
};

exports.createSupplier = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createSupplier" });
  } catch (err) {
    next(err);
  }
};

exports.updateSupplier = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateSupplier" });
  } catch (err) {
    next(err);
  }
};

exports.deactivateSupplier = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deactivateSupplier" });
  } catch (err) {
    next(err);
  }
};

exports.getEvaluations = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getEvaluations" });
  } catch (err) {
    next(err);
  }
};

exports.addEvaluation = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement addEvaluation" });
  } catch (err) {
    next(err);
  }
};
