import mongoose from 'mongoose';
const schema=new mongoose.Schema({
 owner:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
 mediaId:{type:String,required:true,unique:true,index:true},
 fileName:{type:String,required:true,unique:true},
 mimeType:{type:String,enum:['image/jpeg','image/png','image/webp','image/gif'],required:true},
 kind:{type:String,enum:['avatar','banner'],required:true},
 size:{type:Number,required:true,max:15*1024*1024}
},{timestamps:true});
export const MediaAsset=mongoose.models.MediaAsset||mongoose.model('MediaAsset',schema);
