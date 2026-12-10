const pool = require("../config/db");
const feedbackService = require("../services/feedback.service");

exports.getFeedback = async (req, res, next) => {
  try {
    return res.json(await feedbackService.listFeedback(pool));
  } catch (err) {
    return next(err);
  }
};

exports.createFeedback = async (req, res, next) => {
  try {
    const authenticatedUserId = String(req.session.user.id);
    const result = await feedbackService.changeFeedback(pool, "create", null, {
      ...req.body,
      submittedBy: authenticatedUserId,
      userId: authenticatedUserId,
      status: "Pending"
    });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
};

exports.updateFeedback = async (req, res, next) => {
  try {
    return res.json(await feedbackService.changeFeedback(pool, "update", req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
};

exports.deleteFeedback = async (req, res, next) => {
  try {
    return res.json(await feedbackService.changeFeedback(pool, "delete", req.params.id, req.body));
  } catch (err) {
    return next(err);
  }
};
