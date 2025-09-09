const BAD_WORDS = [
  "programming",
  "gooning",
  "offensive",
  "porn"
];

function containsBadWords(text) {
  const lowerText = text.toLowerCase();
  return BAD_WORDS.some(word => lowerText.includes(word));
}

function blockPage() {
  document.documentElement.innerHTML = `
    <head>
      <title>Blocked</title>
      <style>
        body { 
          background: #222; 
          color: #fff; 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          height: 100vh; 
          font-family: sans-serif; 
        }
        .blocked-message {
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="blocked-message">
        <h1>Page Blocked</h1>
        <p>This page contains inappropriate content and has been blocked.</p>
      </div>
    </body>
  `;
}

// Prevent multiple blocks
let alreadyBlocked = false;

function scanAndBlock() {
  if (alreadyBlocked) return;
  const bodyText = document.body ? document.body.innerText : "";
  if (containsBadWords(bodyText)) {
    alreadyBlocked = true;
    blockPage();
  }
}

// Initial scan
scanAndBlock();

// Watch for dynamic content changes
const observer = new MutationObserver(() => {
  scanAndBlock();
});

observer.observe(document.body, { childList: true, subtree: true });