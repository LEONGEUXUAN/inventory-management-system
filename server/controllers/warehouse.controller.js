// Warehouse Location Controller — [Wen Tao]

exports.getLocations = async (req, res, next) => {
  try {
    res.json({ data: [], message: "TODO: Implement getLocations" });
  } catch (err) {
    next(err);
  }
};

exports.createLocation = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement createLocation" });
  } catch (err) {
    next(err);
  }
};

exports.updateLocation = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement updateLocation" });
  } catch (err) {
    next(err);
  }
};

exports.deleteLocation = async (req, res, next) => {
  try {
    res.status(501).json({ message: "TODO: Implement deleteLocation" });
  } catch (err) {
    next(err);
  }
};
