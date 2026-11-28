// Stock Transaction & Reporting Controller — [Kar Kit]

exports.getTransactions = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getTransactions" });
  } catch (err) {
    next(err);
  }
};

exports.createTransaction = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createTransaction" });
  } catch (err) {
    next(err);
  }
};

exports.updateTransaction = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateTransaction" });
  } catch (err) {
    next(err);
  }
};

exports.deleteTransaction = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deleteTransaction" });
  } catch (err) {
    next(err);
  }
};

exports.getReport = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getReport" });
  } catch (err) {
    next(err);
  }
};
