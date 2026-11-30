const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const reviewSchema = new Schema({
    rating:{
        type:Number,
        min:1,
        max:5
    },
    comment:String,
    author: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },
    createdAt:{
        type:Date,
        default:Date.now  //if no date is entered then by default it will take current date
    }

});

module.exports = mongoose.model("Review",reviewSchema);
