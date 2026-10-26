export const PHOTO_CATEGORIES = [
  ['FRONT_VIEW','Front View / House Entrance'],['HALL','Living Room / Hall'],['BEDROOM','Bedroom'],['KITCHEN','Kitchen'],
  ['BATHROOM','Bathroom / Toilet'],['BALCONY','Balcony'],['EXTERIOR','Exterior'],['OTHER','Other Areas'],
] as const;
export const photoCategoryLabel=(value:string)=>value==='LAND'?'Land photo':PHOTO_CATEGORIES.find(([key])=>key===value)?.[1]??'Other Areas';
