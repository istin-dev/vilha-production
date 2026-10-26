export const LAND_TYPES=['RESIDENTIAL','AGRICULTURAL','COMMERCIAL'] as const;
export const ROAD_ACCESS=['PUBLIC_ROAD','PRIVATE_ROAD','NO_ACCESS','UNKNOWN'] as const;
export const LAND_DIRECTIONS=['NORTH','NORTH_EAST','EAST','SOUTH_EAST','SOUTH','SOUTH_WEST','WEST','NORTH_WEST'] as const;
export const BOUNDARIES=['NONE','WALL','FENCING','BOTH','UNKNOWN'] as const;
export const APPROVALS=['DTCP','CMDA','OTHER','NOT_APPROVED','UNKNOWN'] as const;
export const UTILITIES=['AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN'] as const;
export const LAND_FIELDS={landType:'land_type',roadAccess:'road_access',roadWidthFt:'road_width_ft',plotLengthFt:'plot_length_ft',plotWidthFt:'plot_width_ft',landFacing:'land_facing',landOpenSides:'land_open_sides',landOpenDirections:'land_open_directions',boundaryType:'boundary_type',approvalStatus:'approval_status',electricityStatus:'electricity_status',waterStatus:'water_status',landAreaValue:'land_area_value',landAreaUnit:'land_area_unit'} as const;
export const LAND_COLUMNS=Object.values(LAND_FIELDS);
export function landValues(input:any,current?:any):Record<string,any>{
 const result=Object.fromEntries(Object.entries(LAND_FIELDS).map(([key,column])=>[key,Object.hasOwn(input,key)?input[key]:current?.[column]??null]));
 if(typeof result.landOpenDirections==='string')result.landOpenDirections=result.landOpenDirections.split(',').filter((v:string)=>LAND_DIRECTIONS.includes(v as any));
 if(input.landAreaValue===undefined&&current&&current.area_sqft!==input.areaSqft){result.landAreaValue=null;result.landAreaUnit=null;}
 if(input.landOpenSides!==undefined&&input.landOpenDirections===undefined&&current?.land_open_sides!==input.landOpenSides)result.landOpenDirections=[];
 return result;
}
export function landDetails(input:any,current?:any){
 if(input.propertyType!=='Plot')return LAND_COLUMNS.map(()=>null);
 const resolved=landValues(input,current);
 return Object.keys(LAND_FIELDS).map(key=>key==='landOpenDirections'?(resolved[key]?.length?LAND_DIRECTIONS.filter(value=>resolved[key].includes(value)).join(','):null):resolved[key]??null);
}
export function landRequired(input:any,current?:any){
 if(input.propertyType!=='Plot')return true;
 // Old integrations can continue editing legacy plots without inventing unknown details.
 if(current?.property_type==='Plot'&&!current.land_type&&!current.road_access&&input.landType===undefined&&input.roadAccess===undefined)return true;
 const values=landValues(input,current);return Boolean(values.landType&&values.roadAccess);
}
export function publicLandDetails(row:any){
 if(row.property_type!=='Plot')return {};
 return Object.fromEntries(Object.entries(LAND_FIELDS).map(([key,column])=>[key,key==='landOpenDirections'?(row[column]?.split(',').filter((value:string)=>LAND_DIRECTIONS.includes(value as any))??[]):row[column]??null]));
}
