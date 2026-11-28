// Feedback Controller — [Kar Kit]

exports.getFeedback = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getFeedback" });
  } catch (err) {
    next(err);
  }
};

exports.createFeedback = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createFeedback" });
  } catch (err) {
    next(err);
  }
};

exports.updateFeedback = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateFeedback" });
  } catch (err) {
    next(err);
  }
};

exports.deleteFeedback = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deleteFeedback" });
  } catch (err) {
    next(err);
  }
};
