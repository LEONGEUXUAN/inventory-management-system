// Goods Controller — [Wen Tao]

exports.getGoods = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getGoods" });
  } catch (err) {
    next(err);
  }
};

exports.createGoods = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createGoods" });
  } catch (err) {
    next(err);
  }
};

exports.updateGoods = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateGoods" });
  } catch (err) {
    next(err);
  }
};

exports.deactivateGoods = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deactivateGoods" });
  } catch (err) {
    next(err);
  }
};
