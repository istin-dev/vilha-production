export const LAND_TYPES=[['RESIDENTIAL','Residential'],['AGRICULTURAL','Agricultural'],['COMMERCIAL','Commercial']] as const;
export const ROAD_ACCESS=[['PUBLIC_ROAD','Public road'],['PRIVATE_ROAD','Private road'],['NO_ACCESS','No road access'],['UNKNOWN','Unknown']] as const;
export const LAND_DIRECTIONS=[['NORTH','North'],['NORTH_EAST','North-east'],['EAST','East'],['SOUTH_EAST','South-east'],['SOUTH','South'],['SOUTH_WEST','South-west'],['WEST','West'],['NORTH_WEST','North-west']] as const;
export const BOUNDARIES=[['NONE','No wall or fencing'],['WALL','Boundary wall'],['FENCING','Fencing'],['BOTH','Wall and fencing'],['UNKNOWN','Unknown']] as const;
export const APPROVALS=[['DTCP','DTCP'],['CMDA','CMDA'],['OTHER','Other'],['NOT_APPROVED','Not approved'],['UNKNOWN','Unknown']] as const;
export const UTILITIES=[['AVAILABLE','Available'],['NEARBY','Nearby'],['NOT_AVAILABLE','Not available'],['UNKNOWN','Unknown']] as const;
export const LAND_FILTER_KEYS=['landType','roadAccess','minRoadWidth','landFacing','minOpenSides','boundary','approval','electricity','water'];
export type LandDetails={landType?:string|null;roadAccess?:string|null;roadWidthFt?:number|null;plotLengthFt?:number|null;plotWidthFt?:number|null;landFacing?:string|null;landOpenSides?:number|null;landOpenDirections?:string[];boundaryType?:string|null;approvalStatus?:string|null;electricityStatus?:string|null;waterStatus?:string|null;landAreaValue?:number|null;landAreaUnit?:string|null};
export const optionLabel=(options:readonly(readonly[string,string])[],value?:string|null)=>options.find(([key])=>key===value)?.[1]||'Not specified';
const map={landType:'land_type',roadAccess:'road_access',roadWidthFt:'road_width_ft',plotLengthFt:'plot_length_ft',plotWidthFt:'plot_width_ft',landFacing:'land_facing',landOpenSides:'land_open_sides',landOpenDirections:'land_open_directions',boundaryType:'boundary_type',approvalStatus:'approval_status',electricityStatus:'electricity_status',waterStatus:'water_status',landAreaValue:'land_area_value',landAreaUnit:'land_area_unit'};
export function landFromRow(row:Record<string,unknown>):LandDetails{return Object.fromEntries(Object.entries(map).map(([key,column])=>[key,key==='landOpenDirections'?(typeof row[column]==='string'?(row[column] as string).split(','):row[column]||[]):row[column]??null]));}
export function landRows(value:LandDetails):[string,string][]{
 const rows:[string,string][]=[['Land type',optionLabel(LAND_TYPES,value.landType)],['Road access',optionLabel(ROAD_ACCESS,value.roadAccess)]];
 if(value.roadWidthFt)rows.push(['Road width',`${value.roadWidthFt} ft`]);
 if(value.plotLengthFt&&value.plotWidthFt)rows.push(['Plot dimensions',`${value.plotLengthFt} × ${value.plotWidthFt} ft`]);
 if(value.landFacing)rows.push(['Land facing',optionLabel(LAND_DIRECTIONS,value.landFacing)]);
 if(value.landOpenSides)rows.push(['Open sides',String(value.landOpenSides)]);
 if(value.landOpenDirections?.length)rows.push(['Open-side directions',value.landOpenDirections.map(direction=>optionLabel(LAND_DIRECTIONS,direction)).join(', ')]);
 if(value.boundaryType)rows.push(['Boundary / fencing',optionLabel(BOUNDARIES,value.boundaryType)]);
 if(value.approvalStatus)rows.push(['Approval status (owner reported)',optionLabel(APPROVALS,value.approvalStatus)]);
 if(value.electricityStatus)rows.push(['Electricity',optionLabel(UTILITIES,value.electricityStatus)]);
 if(value.waterStatus)rows.push(['Water',optionLabel(UTILITIES,value.waterStatus)]);
 return rows;
}
