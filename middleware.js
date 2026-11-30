module.exports.isLoggedIn = (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.session.redirectUrl = req.originalUrl;
        return res.redirect('/login');
    }
    next();
};

module.exports.isOwner = async (req, res, next) => {
    const Listing = require('./models/listing.js');
    const { id } = req.params;
    const listingData = await Listing.findById(id);
    if (!listingData) return res.status(404).send('Listing not found');
    if (!listingData.owner || !listingData.owner.equals(req.user._id)) {
        return res.redirect(`/listings/${id}`);
    }
    next();
};

module.exports.isHost = (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.session.redirectUrl = req.originalUrl;
        return res.redirect('/login?portal=partner');
    }
    if (req.user.role !== 'host' && req.user.role !== 'admin') {
        req.flash('error', 'Access restricted to Resort & Hotel Partners. Please switch to hosting or sign up as a Host.');
        return res.redirect('/host/join');
    }
    next();
};
