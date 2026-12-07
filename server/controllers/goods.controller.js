const pool = require("../config/db");
const goodsService = require("../services/goods.service");

exports.getGoods = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      "SELECT goods_id, name, category, total_qty, unit, safety_status, low_stock_threshold FROM goods WHERE is_active = TRUE ORDER BY goods_id"
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
};

exports.getSnapshot = async (req, res, next) => {
  try {
    return res.json(await goodsService.snapshot(pool));
  } catch (err) {
    return next(err);
  }
};

exports.createGoods = async (req, res, next) => {
  try {
    return res.status(201).json(await goodsService.changeGoods(pool, "create", null, req.body));
  } catch (err) {
    return next(err);
  }
};

exports.updateGoods = async (req, res, next) => {
  try {
    return res.json(await goodsService.changeGoods(pool, "update", req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
};

exports.deactivateGoods = async (req, res, next) => {
  try {
    return res.json(await goodsService.changeGoods(pool, "delete", req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
};
