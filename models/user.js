//model for user database (login signup etc)

const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const passportLocalMongoose = require("passport-local-mongoose");  //you can see in passport docs this we gave to write(mongoose plugin for passport local stratergy)

const userSchema = new Schema({
    email:{
        type:String,
        required:true
    },
    phone: String,
    businessName: String,
    propertyType: String,
    avatar: {
        type: String,
        default: "https://ui-avatars.com/api/?name=User&background=ff385c&color=fff"
    },
    role: {
        type: String,
        enum: ["user","host","admin"],
        default: "user"
    },
    wishlist: [{
        type: Schema.Types.ObjectId,
        ref: "listing"
    }],
    bookings: [{
        type: Schema.Types.ObjectId,
        ref: "Booking"
    }],
    createdAt: {
        type: Date,
        default: Date.now
    }
});

userSchema.plugin(passportLocalMongoose);  //we are adding passport local mongoose as plugin to user schema (so that we can use its methods like register , authenticate etc)

//this passport plugin above automatically adds username,password field with salting hashing etc so no need to write all that .


module.exports = mongoose.model("User",userSchema);
