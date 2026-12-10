const adminEmails = [
    "briola1980@gmail.com",
    "Christoffer.soderlundy@gmail.com"
];

function checkIfAdmin(user) {
    if (!user || !user.email) return false;
    return adminEmails.includes(user.email.toLowerCase().trim());
}