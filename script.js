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
if(typeof cartSidebar.setAttribute === "function"){
cartSidebar.setAttribute("aria-hidden", "false");
}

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
if(typeof cartSidebar.setAttribute === "function"){
cartSidebar.setAttribute("aria-hidden", "true");
}

const trigger = cartTrigger;
cartTrigger = null;
if(trigger?.isConnected !== false && typeof trigger?.focus === "function"){
trigger.focus();
}

}
if (typeof document.addEventListener === "function") {
    document.addEventListener("click", function(event) {
        const cartSidebar = document.getElementById("cart-sidebar");

        if (!cartSidebar || !cartSidebar.classList.contains("active")) {
            return;
        }

        if (cartSidebar.contains(event.target)) {
            return;
        }

        const cartButton = event.target.closest(
            '[onclick*="openCart"], #cart-icon, .cart-icon'
        );

        if (cartButton) {
            return;
        }

        closeCart();
    });
}
const FOCUSABLE_SELECTOR =
"a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

function getModalFocusableElements(container){
if(!container || typeof container.querySelectorAll !== "function"){
return [];
}
return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function(el){
if(!el || el.disabled || el.hidden){
return false;
}
if(typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true"){
return false;
}
if(el.style && el.style.display === "none"){
return false;
}
return true;
});
}

function getActiveModalDialog(){
const popup = document.getElementById("product-popup");
if(popup && popup.style && popup.style.display === "flex"){
return popup;
}
const cartSidebar = document.getElementById("cart-sidebar");
if(cartSidebar && cartSidebar.classList && typeof cartSidebar.classList.contains === "function" && cartSidebar.classList.contains("active")){
return cartSidebar;
}
return null;
}
if (typeof document.addEventListener === "function") {
document.addEventListener("keydown", function(event){

if (!event) {
return;
}

if (event.key === "Escape") {
const dialog = getActiveModalDialog();

if (dialog && dialog.id === "product-popup") {
    closePopup();
} else if (dialog && dialog.id === "cart-sidebar") {
    closeCart();
}

return;
}

if (event.key !== "Tab") {
return;
}
const dialog = getActiveModalDialog();
if(!dialog){
return;
}
const focusables = getModalFocusableElements(dialog);
if(focusables.length === 0){
if(typeof event.preventDefault === "function"){
event.preventDefault();
}
return;
}
const first = focusables[0];
const last = focusables[focusables.length - 1];
const active = document.activeElement;
if(event.shiftKey){
if(!focusables.includes(active) || active === first){
if(typeof event.preventDefault === "function"){
event.preventDefault();
}
if(typeof last.focus === "function"){
last.focus();
}
}
}else if(!focusables.includes(active) || active === last){
if(typeof event.preventDefault === "function"){
event.preventDefault();
}
if(typeof first.focus === "function"){
first.focus();
}
}
});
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