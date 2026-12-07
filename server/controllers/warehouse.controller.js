const pool = require("../config/db");
const goodsService = require("../services/goods.service");
const warehouseService = require("../services/warehouse.service");

exports.getLayout = async (req, res, next) => {
  try {
    const snapshot = await goodsService.snapshot(pool);
    return res.json(snapshot.layout);
  } catch (err) {
    return next(err);
  }
};

exports.updateLayout = async (req, res, next) => {
  try {
    return res.json(await warehouseService.changeLayout(pool, req.body));
  } catch (err) {
    return next(err);
  }
};

exports.moveGoods = async (req, res, next) => {
  try {
    return res.json(await warehouseService.moveGoods(pool, req.body));
  } catch (err) {
    return next(err);
  }
};
