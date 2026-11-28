// Users Controller — [Eu Xuan]
// Rules: Admin views all & searches; Staff views own profile;
// Deactivate (Status='Inactive') blocked if self or has StockTransactions.

exports.getUsers = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getUsers" });
  } catch (err) {
    next(err);
  }
};

exports.createUser = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createUser" });
  } catch (err) {
    next(err);
  }
};

exports.updateUser = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateUser" });
  } catch (err) {
    next(err);
  }
};

exports.deactivateUser = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deactivateUser" });
  } catch (err) {
    next(err);
  }
};
