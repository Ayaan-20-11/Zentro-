// storage.js may not have loaded before script.js: prefer safeGetStorage
// when available, and fall back to a direct (guarded) read otherwise, so
// a throwing localStorage.getItem never crashes cart/scroll listeners.
let storedName = "";
if(typeof safeGetStorage === "function"){
storedName = safeGetStorage("userName", "") || "";
}else{
try{
storedName = localStorage.getItem("userName") || "";
}catch{
storedName = "";
}
}

const trimmedName =
storedName.trim();

const welcomeUser =
document.getElementById("welcome-user");

if(trimmedName && welcomeUser){

welcomeUser.innerText =
"Welcome, " + trimmedName + " 👋";

}
let cartTrigger = null;

function openCart(){

const cartSidebar =
document.getElementById("cart-sidebar");

if(!cartSidebar){

return;

}

if(!cartSidebar.classList.contains("active")){
cartTrigger = typeof document.activeElement?.focus === "function" ? document.activeElement : null;
}

cartSidebar.classList.add("active");

const closeButton = document.getElementById("close-cart");
if(typeof closeButton?.focus === "function"){
closeButton.focus();
}

}

function closeCart(){

const cartSidebar =
document.getElementById("cart-sidebar");

if(!cartSidebar){

return;

}

cartSidebar.classList.remove("active");

const trigger = cartTrigger;
cartTrigger = null;
if(trigger?.isConnected !== false && typeof trigger?.focus === "function"){
trigger.focus();
}

}
window.addEventListener("scroll", function(){

let reveals =
document.querySelectorAll(".reveal");

reveals.forEach(function(item){

let windowHeight =
window.innerHeight;

let revealTop =
item.getBoundingClientRect().top;

if(revealTop < windowHeight - 100){

item.classList.add("active");

}

});

});
window.dispatchEvent(
new Event("scroll")
);
function reveal(){

let reveals =
document.querySelectorAll(".reveal");

reveals.forEach(item=>{

let top =
item.getBoundingClientRect().top;

let height =
window.innerHeight;

if(top < height - 100){

item.classList.add("active");

}

});

}

window.addEventListener(
"scroll",
reveal
);

reveal();