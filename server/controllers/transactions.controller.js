const pool = require("../config/db");
const transactionsService = require("../services/transactions.service");

exports.getTransactions = async (req, res, next) => {
  try {
    return res.json(await transactionsService.listTransactions(pool));
  } catch (err) {
    return next(err);
  }
};

exports.createTransaction = async (req, res, next) => {
  try {
    const body = {
      ...req.body,
      recordedBy: String(req.session.user.id)
    };
    return res.status(201).json(await transactionsService.changeTransaction(pool, "create", null, body));
  } catch (err) {
    return next(err);
  }
};

exports.updateTransaction = async (req, res, next) => {
  try {
    const body = {
      ...req.body,
      recordedBy: String(req.session.user.id)
    };
    return res.json(await transactionsService.changeTransaction(pool, "update", req.params.id, body, req.session.user.id));
  } catch (err) {
    return next(err);
  }
};

exports.deleteTransaction = async (req, res, next) => {
  try {
    return res.json(await transactionsService.changeTransaction(pool, "delete", req.params.id, req.body, req.session.user.id));
  } catch (err) {
    return next(err);
  }
};

exports.bulkDeleteTransactions = async (req, res, next) => {
  try {
    return res.json(await transactionsService.bulkDeleteTransactions(pool, req.body?.items, req.session.user.id));
  } catch (err) {
    return next(err);
  }
};

exports.getReports = async (req, res, next) => {
  try {
    return res.json(await transactionsService.listReports(pool));
  } catch (err) {
    return next(err);
  }
};

exports.createReport = async (req, res, next) => {
  try {
    const body = {
      ...req.body,
      generatedBy: String(req.session.user.id)
    };
    return res.status(201).json(await transactionsService.generateReport(pool, body));
  } catch (err) {
    return next(err);
  }
};

exports.deleteReport = async (req, res, next) => {
  try {
    return res.json(await transactionsService.deleteReport(pool, req.params.id));
  } catch (err) {
    return next(err);
  }
};
