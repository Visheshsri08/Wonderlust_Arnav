const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const bookingSchema = new Schema({
    listing: { type: Schema.Types.ObjectId, ref: "listing", required: true },
    guest: { type: Schema.Types.ObjectId, ref: "User", required: true },
    host: { type: Schema.Types.ObjectId, ref: "User" },
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, required: true },
    guests: { type: Number, required: true, default: 1 },
    totalPrice: { type: Number, required: true },
    nightlyRate: { type: Number, required: true },
    serviceFee: { type: Number, default: 0 },
    cleaningFee: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    nights: { type: Number, required: true },
    discountAmount: { type: Number, default: 0 },
    promoCode: { type: String, default: "" },
    bookingCode: { type: String, unique: true },
    paymentMethod: { type: String, enum: ["razorpay", "pay_at_hotel"], default: "razorpay" },
    status: { type: String, enum: ["pending","confirmed","cancelled","completed","checked_in"], default: "pending" },
    paymentId: String,
    paymentStatus: { type: String, enum: ["pending","completed","failed","refunded"], default: "pending" },
    specialRequests: String,
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Booking", bookingSchema);
