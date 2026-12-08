const trimmedName =
(localStorage.getItem("userName") || "").trim();

const welcomeUser =
document.getElementById("welcome-user");

if(trimmedName && welcomeUser){

welcomeUser.innerText =
"Welcome, " + trimmedName + " 👋";

}
function openCart(){

const cartSidebar =
document.getElementById("cart-sidebar");

if(!cartSidebar){

return;

}

cartSidebar.classList.add("active");

}

function closeCart(){

const cartSidebar =
document.getElementById("cart-sidebar");

if(!cartSidebar){

return;

}

cartSidebar.classList.remove("active");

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