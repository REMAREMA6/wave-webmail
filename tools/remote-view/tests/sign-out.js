// Sign the remote browser out of Larkfield Mail once testing is over.
const b = button('Sign Out');
if (!b) return { found: false };
b.click();
await sleep(2000);
return { found: true, signInShown: !!$('input[type=password]'), dialogs: seen };
