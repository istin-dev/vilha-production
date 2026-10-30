/** Clear addresses/phone drafts when a session ends or its identity changes. */
export function clearPrivateDrafts(){
 try{for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith('vilha-draft-'))localStorage.removeItem(key);}}catch{/* Storage may be unavailable; signing out must still work. */}
}
