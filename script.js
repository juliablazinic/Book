/* Main script for Dreamy Book Social */

// Core state variables
var books = [];
var library = [];
var ratings = {};
var bookmarks = {};
// Wishlists: mapping from list name to array of book ids
var wishlists = {};

// Track the book currently being modified in the wishlist modal
var wishlistModalBook = null;
// Notes/annotations feature removed
var chartInstance;
var userProfile = null;
var friendList = [];

// Reviews keyed by book id: array of {user, avatar, rating, comment}
// Each review entry also tracks a timestamp
var reviews = {};
// Count of reads per book id
var readCounts = {};
// Reading progress keyed by book id (percentage or index)
var readingProgress = {};
// Tracks books the user has finished reading
var finishedBooks = [];

// Track which review replies are visible on the book page.
// Structure: { [bookId]: { [reviewIndex]: boolean } }
var reviewRepliesOpen = {};

// Track which books have been purchased for full reading.
// Books in the library may include previews or saved titles; purchasedBooks records actual paid purchases.
var purchasedBooks = [];

// When editing a review, store its timestamp so that editing does not change time ago
var editingReviewTimestamp = null;

// Track reply context for posting replies via the shared review form.
// If set, posting will create or update a reply rather than a new top‑level review.
// Structure: { bookId: string, reviewIndex: number, replyPath: number[] }
var replyTarget = null;
// Track editing context for editing an existing reply.  When not null, saveReview will update
// the targeted reply rather than adding a new entry.  Structure matches replyTarget.
var editingReplyTarget = null;

// ID of the book currently being viewed on the book page (used for back/add actions)
var currentBookId = null;

// Current wishlist list being viewed in wishlist page
var currentWishlistList = 'Uncategorized';

// Current reading session details for progress updates
var currentReadingSession = null;

// Track last active page before opening book detail
var lastActivePage = 'home';

// Close the full book detail page and return to the last active section
function closeBookPage() {
  var bookPage = document.getElementById('book-page');
  if (bookPage && bookPage.classList.contains('active')) {
    bookPage.classList.remove('active');
    // Show the previously active page
    var targetId = lastActivePage || 'home';
    var target = document.getElementById(targetId);
    if (target) target.classList.add('active');
    // Update nav highlight
    var navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(function (l) { l.classList.remove('active'); });
    var activeLink = document.querySelector('.nav-link[data-page="' + targetId + '"]');
    if (activeLink) activeLink.classList.add('active');
    // Refresh page-specific displays
    if (targetId === 'home') {
      displayHomeSections();
    } else if (targetId === 'search') {
      displaySearchResults();
    } else if (targetId === 'library') {
      displayLibrary();
      displayWishlist();
      displayFinished();
    } else if (targetId === 'profile') {
      displayProfile();
      updateAnalytics();
    } else if (targetId === 'settings') {
      loadSettings();
    }
  }
}

// Initialize default reviews for sample books if none exist in storage
function initializeSampleReviews() {
  if (localStorage.getItem('reviews')) return;
  var sampleReviews = {};
  // Reviews for Magic Dreamland (id 1)
  var now = Date.now();
  sampleReviews['1'] = [
    { user: 'Alex', avatar: '', rating: 4, comment: 'A whimsical adventure that captured my imagination.', timestamp: now - 60 * 60 * 1000 }, // 1 hour ago
    { user: 'Maya', avatar: '', rating: 5, comment: 'Absolutely loved the dreamlike quality of this book!', timestamp: now - 3 * 60 * 60 * 1000 } // 3 hours ago
  ];
  // Reviews for Places With Stories (id 2)
  sampleReviews['2'] = [
    { user: 'Jordan', avatar: '', rating: 3, comment: 'Enjoyable read, though a bit slow in the middle.', timestamp: now - 2 * 24 * 60 * 60 * 1000 }, // 2 days ago
    { user: 'Sophie', avatar: '', rating: 4, comment: 'Beautifully written and heartwarming.', timestamp: now - 10 * 24 * 60 * 60 * 1000 } // 10 days ago
  ];
  localStorage.setItem('reviews', JSON.stringify(sampleReviews));
}

// Utility to count words in a string
function countWords(str) {
  if (!str) return 0;
  return str
    .trim()
    .split(/\s+/)
    .filter(function (w) {
      return w.length > 0;
    }).length;
}

// Format a timestamp into a relative "time ago" string
function formatTimeAgo(timestamp) {
  var now = Date.now();
  var diff = now - timestamp;
  var minute = 60 * 1000;
  var hour = 60 * minute;
  var day = 24 * hour;
  var week = 7 * day;
  var month = 30 * day;
  var year = 365 * day;
  if (diff < minute) return 'just now';
  if (diff < hour) return Math.floor(diff / minute) + ' min ago';
  if (diff < day) return Math.floor(diff / hour) + ' hours ago';
  if (diff < week) return Math.floor(diff / day) + ' days ago';
  if (diff < month) return Math.floor(diff / week) + ' weeks ago';
  if (diff < year) return Math.floor(diff / month) + ' months ago';
  return Math.floor(diff / year) + ' years ago';
}

// Compute average rating for a given book id
function averageRating(bookId) {
  var revs = reviews[bookId] || [];
  if (revs.length === 0) return ratings[bookId] || 0;
  var total = revs.reduce(function (sum, r) {
    return sum + (r.rating || 0);
  }, 0);
  return total / revs.length;
}

// Create a card element for a book with rating/reads info
function createBookCard(book) {
  var card = document.createElement('div');
  card.className = 'card';
  var avg = averageRating(book.id);
  var reads = readCounts[book.id] || 0;
  card.innerHTML =
    '<img src="' + book.image + '" alt="' + book.title + '" />' +
    '<div class="card-content">' +
    '<h3>' + book.title + '</h3>' +
    '<p>' + book.author + '</p>' +
    '<p class="price">$' + parseFloat(book.price).toFixed(2) + '</p>' +
    '<p class="rating">⭐ ' + (avg ? avg.toFixed(1) : '0.0') + ' · ' + reads + ' reads</p>' +
    '</div>';
  card.addEventListener('click', function () {
    // Determine current active page to return later
    var activeSection = document.querySelector('main .page.active');
    if (activeSection) {
      lastActivePage = activeSection.id;
    } else {
      lastActivePage = 'home';
    }
    openBookPage(book);
  });
  return card;
}

// Create a book card that includes a progress bar for reading progress
function createBookCardWithProgress(book, progress) {
  var card = createBookCard(book);
  // Create progress bar container
  var progContainer = document.createElement('div');
  progContainer.className = 'progress-container-card';
  var progBar = document.createElement('div');
  progBar.className = 'progress';
  progBar.style.width = (progress || 0) + '%';
  progContainer.appendChild(progBar);
  card.appendChild(progContainer);
  return card;
}

// Predefined categories for filters
var GENRES = [
  'Fantasy',
  'Romance',
  'Science Fiction',
  'Mystery',
  'Thriller',
  'Horror',
  'Historical',
  'Young Adult',
  'Contemporary',
  'Non‑Fiction',
  'Adventure',
  'Comedy'
];
var TROPES = [
  'Enemies to Lovers',
  'Friends to Lovers',
  'Forbidden Love',
  'Love Triangle',
  'Coming of Age',
  'Quest',
  'Redemption',
  'Chosen One',
  'Time Travel',
  'Second Chances'
];

// Helper to find a book by id in the books array
function getBookById(id) {
  for (var i = 0; i < books.length; i++) {
    if (books[i].id === id) return books[i];
  }
  return null;
}
var RELATIONSHIPS = [
  'Friends',
  'Enemies',
  'Family',
  'Lovers',
  'Mentor‑Student',
  'Rivals',
  'Strangers',
  'Co‑workers',
  'Partners',
  'Self‑discovery'
];
var MOODS = [
  'Feel‑Good',
  'Dark',
  'Mysterious',
  'Action‑packed',
  'Slow‑burn',
  'Emotional',
  'Heartwarming',
  'Humorous',
  'Inspirational',
  'Suspenseful'
];
var TAGS = [
  'Magic',
  'Adventure',
  'Dreamy',
  'Travel',
  'Space',
  'Animals',
  'Mythology',
  'Historical',
  'Technology',
  'Nature',
  'Self‑Help',
  'Crime',
  'Drama',
  'Epic',
  'Short Story'
];

// Helper to determine if a book should be hidden due to mature filter
function shouldHideBook(book) {
  // Hide if user has toggled hide-mature in settings and the book is marked as mature
  var hideFlag = localStorage.getItem('hideMature') === 'true';
  return hideFlag && book.mature;
}

// Sample users for social features
var SAMPLE_USERS = [
  { username: 'Alex', topGenres: ['Fantasy', 'Adventure'] },
  { username: 'Maya', topGenres: ['Romance', 'Contemporary'] },
  { username: 'Jordan', topGenres: ['Science Fiction', 'Thriller'] },
  { username: 'Sophie', topGenres: ['Historical', 'Mystery'] },
  { username: 'Kai', topGenres: ['Young Adult', 'Fantasy'] }
];

// Hard‑coded initial books to avoid fetch restrictions
var INITIAL_BOOKS = [
  {
    id: '1',
    title: 'Magic Dreamland',
    author: 'Ava Night',
    price: 6.99,
    genre: 'Fantasy',
    trope: 'Quest',
    relationship: 'Mentor‑Student',
    mood: 'Dreamy',
    tags: ['dream', 'magic', 'adventure'],
    description:
      'In a world where dreams spill into reality, a young heroine must restore the balance before the nightmares consume everything.',
    image: 'magic_dreamland.png',
    preview:
      'The mist curled around the old oak tree as Lucy stepped into the clearing...'
    ,
    fullContent:
      'The mist curled around the old oak tree as Lucy stepped into the clearing...\nMore pages coming soon.',
    wordCount: 5000,
    images: ['magic_dreamland.png', 'book1.png'],
    mature: false
  },
  {
    id: '2',
    title: 'Places With Stories',
    author: 'Ben Walker',
    price: 4.49,
    genre: 'Romance',
    trope: 'Strangers to Friends',
    relationship: 'Strangers',
    mood: 'Heartwarming',
    tags: ['travel', 'soulmates', 'journey'],
    description:
      'Two strangers meet in a faraway city and discover their lives are entwined by stories from another time.',
    image: 'places_with_stories.png',
    preview:
      "The sun dipped behind the pyramids, casting golden shadows on the water. Sara couldn't shake the feeling that she had been here before...",
    fullContent:
      "The sun dipped behind the pyramids, casting golden shadows on the water. Sara couldn't shake the feeling that she had been here before...\nThis is the full story.",
    wordCount: 7000,
    images: ['places_with_stories.png', 'book2.png'],
    mature: false
  }
];

// Initialize application on DOM ready
function init() {
  applyDarkMode();
  // Clear storage on first run to remove data from previous sessions. This ensures
  // that stale published books or library items don’t persist across new
  // versions of the prototype. Once cleared, set a flag so this only happens
  // once.
  if (!localStorage.getItem('appInitialized')) {
    localStorage.clear();
    localStorage.setItem('appInitialized', 'true');
  }
  initializeSampleReviews();
  // Check if a user profile exists and user is logged in
  var stored = localStorage.getItem('userProfile');
  if (stored) {
    userProfile = JSON.parse(stored);
    // Hide login, show app
    var loginPage = document.getElementById('login');
    if (loginPage) loginPage.style.display = 'none';
    var nav = document.getElementById('navbar');
    if (nav) nav.style.display = '';
    // Start main app
    startApp();
  } else {
    // Show login page, hide navbar and main pages
    var nav = document.getElementById('navbar');
    if (nav) nav.style.display = 'none';
    var mainPages = document.querySelectorAll('main .page');
    mainPages.forEach(function (p) {
      p.style.display = 'none';
    });
    // Setup login button
    var loginBtn = document.getElementById('login-btn');
    if (loginBtn) {
      loginBtn.addEventListener('click', function () {
        var username = document.getElementById('login-username').value.trim();
        var avatar = document.getElementById('login-avatar').value.trim();
        if (!username) {
          alert('Please enter a username');
          return;
        }
        userProfile = {
          username: username,
          avatar: avatar || '',
          bio: '',
          joinDate: new Date().toISOString(),
          privacy: 'public'
        };
        localStorage.setItem('userProfile', JSON.stringify(userProfile));
        // Hide login and show app
        var loginSection = document.getElementById('login');
        if (loginSection) loginSection.style.display = 'none';
        if (nav) nav.style.display = '';
        // Show main pages (except login)
        var pages = document.querySelectorAll('main .page');
        pages.forEach(function (p) {
          p.style.display = '';
        });
        startApp();
      });
    }
  }
}

// Start main app logic after login
function startApp() {
  // Populate filter selects and datalists
  populateFilters();
  loadBooks();
  setupEventListeners();
  displayProfile();
}

// Load books and state from localStorage
function loadBooks() {
  var published = JSON.parse(localStorage.getItem('publishedBooks') || '[]');
  books = INITIAL_BOOKS.concat(published);
  // Deduplicate books by id to avoid duplicates in the marketplace
  // Create a map keyed by id so later entries override earlier ones (user published books may replace initial ones)
  var uniqueMap = {};
  books.forEach(function (book) {
    uniqueMap[book.id] = book;
  });
  books = Object.keys(uniqueMap).map(function (id) {
    return uniqueMap[id];
  });
  library = JSON.parse(localStorage.getItem('library') || '[]');
  ratings = JSON.parse(localStorage.getItem('ratings') || '{}');
  bookmarks = JSON.parse(localStorage.getItem('bookmarks') || '{}');
  wishlists = JSON.parse(localStorage.getItem('wishlists') || '{}');

  // Load purchasedBooks separately so that plus button adds to profile but purchase button grants full access
  purchasedBooks = JSON.parse(localStorage.getItem('purchasedBooks') || '[]');
  friendList = JSON.parse(localStorage.getItem('friendList') || '[]');
  reviews = JSON.parse(localStorage.getItem('reviews') || '{}');
  readCounts = JSON.parse(localStorage.getItem('readCounts') || '{}');
  readingProgress = JSON.parse(localStorage.getItem('readingProgress') || '{}');
  finishedBooks = JSON.parse(localStorage.getItem('finishedBooks') || '[]');
  // initial search results
  displayLibrary();
  displayWishlist();
  displayFinished();
  updateAnalytics();
  recommendBooks();
  displayProfile();
  displayHomeSections();
  displaySearchResults();
}

// Display search results based on query and filters
function displaySearchResults() {
  var container = document.getElementById('search-results');
  if (!container) return;
  container.innerHTML = '';
  var queryInput = document.getElementById('search-query');
  var query = queryInput ? queryInput.value.toLowerCase() : '';
  var filters = getSearchFilters();
  var results = books.filter(function (book) {
    // search text match in title, author, genre or tags
    var matchesQuery =
      !query ||
      book.title.toLowerCase().indexOf(query) !== -1 ||
      book.author.toLowerCase().indexOf(query) !== -1 ||
      book.genre.toLowerCase().indexOf(query) !== -1 ||
      book.tags.join(' ').toLowerCase().indexOf(query) !== -1;
    // multi-select filters
    var matchesGenre = filters.genres.length === 0 || filters.genres.includes(book.genre);
    var matchesTrope = filters.tropes.length === 0 || filters.tropes.includes(book.trope);
    var matchesRelationship =
      filters.relationships.length === 0 || filters.relationships.includes(book.relationship);
    var matchesMood = filters.moods.length === 0 || filters.moods.includes(book.mood);
    var matchesTag = filters.tags.length === 0 || filters.tags.some(function (t) {
      return book.tags.includes(t);
    });
    // word count filter
    var matchesWords = true;
    if (filters.wordCount) {
      var wc = book.wordCount || 0;
      var range = filters.wordCount;
      if (range === '<5000') matchesWords = wc < 5000;
      else if (range === '5000-20000') matchesWords = wc >= 5000 && wc < 20000;
      else if (range === '20000-50000') matchesWords = wc >= 20000 && wc < 50000;
      else if (range === '>50000') matchesWords = wc >= 50000;
    }
    // maturity filter
    var matchesMaturity = true;
    if (filters.maturity) {
      if (filters.maturity === 'mature') {
        matchesMaturity = !!book.mature;
      } else if (filters.maturity === 'non-mature') {
        matchesMaturity = !book.mature;
      }
    }
    // Hide mature books if hideMature toggle is enabled
    if (shouldHideBook(book)) {
      matchesMaturity = false;
    }
    return (
      matchesQuery &&
      matchesGenre &&
      matchesTrope &&
      matchesRelationship &&
      matchesMood &&
      matchesTag &&
      matchesWords &&
      matchesMaturity
    );
  });
  // sort results
  var sortSelect = document.getElementById('sort-by');
  var sort = sortSelect ? sortSelect.value : 'relevance';
  results = results.slice();
  if (sort === 'popular') {
    results.sort(function (a, b) {
      var readsA = readCounts[a.id] || 0;
      var readsB = readCounts[b.id] || 0;
      var avgA = averageRating(a.id);
      var avgB = averageRating(b.id);
      // sort by reads then rating
      if (readsB !== readsA) return readsB - readsA;
      return avgB - avgA;
    });
  } else {
    // relevance: sort by rating
    results.sort(function (a, b) {
      return averageRating(b.id) - averageRating(a.id);
    });
  }
  if (results.length === 0) {
    container.innerHTML = '<p>No books found.</p>';
    return;
  }
  results.forEach(function (book) {
    var card = createBookCard(book);
    container.appendChild(card);
  });
}

// Display user's library
function displayLibrary() {
  var container = document.getElementById('library-list');
  if (!container) return;
  container.innerHTML = '';
  var userBooks = books.filter(function (b) {
    return library.indexOf(b.id) !== -1;
  });
  if (userBooks.length === 0) {
    container.innerHTML = '<p>Your library is empty. Save books you like!</p>';
    return;
  }
  userBooks.forEach(function (book) {
    var prog = readingProgress[book.id] ? readingProgress[book.id].percent || 0 : 0;
    var card = createBookCardWithProgress(book, prog);
    container.appendChild(card);
  });
}

// Display wishlisted books
function displayWishlist() {
  var listContainer = document.getElementById('wishlist-list');
  var listsBar = document.getElementById('wishlist-lists-bar');
  if (!listContainer || !listsBar) return;
  // Reset containers
  listContainer.innerHTML = '';
  listsBar.innerHTML = '';
  // Build list names (categories)
  var names = Object.keys(wishlists);
  names.unshift('Uncategorized');
  // If there are wishlisted books, show bar; else hide
  var hasAny = false;
  // Create category buttons
  names.forEach(function (name) {
    var btn = document.createElement('button');
    btn.textContent = name;
    if (name === currentWishlistList) btn.classList.add('active');
    btn.addEventListener('click', function () {
      currentWishlistList = name;
      displayWishlist();
    });
    listsBar.appendChild(btn);
    // Determine if category has books
    if (name === 'Uncategorized') {
      // books not assigned to any list
      var bookmarkedIds = Object.keys(bookmarks).filter(function (id) { return bookmarks[id]; });
      var listedIds = [];
      Object.keys(wishlists).forEach(function (listName) {
        listedIds = listedIds.concat(wishlists[listName]);
      });
      var uncategorized = bookmarkedIds.filter(function (id) { return listedIds.indexOf(id) === -1; });
      if (uncategorized.length > 0) hasAny = true;
    } else {
      if (wishlists[name] && wishlists[name].length > 0) hasAny = true;
    }
  });
  // Show or hide bar
  if (hasAny) {
    listsBar.classList.remove('hidden');
  } else {
    listsBar.classList.add('hidden');
    listContainer.innerHTML = '<p>Your wishlist is empty.</p>';
    return;
  }
  // Determine books for current list
  var displayBooks = [];
  if (currentWishlistList === 'Uncategorized') {
    var bookmarkedIds = Object.keys(bookmarks).filter(function (id) { return bookmarks[id]; });
    var listedIds = [];
    Object.keys(wishlists).forEach(function (listName) {
      listedIds = listedIds.concat(wishlists[listName]);
    });
    var uncategorizedIds = bookmarkedIds.filter(function (id) { return listedIds.indexOf(id) === -1; });
    displayBooks = books.filter(function (b) { return uncategorizedIds.indexOf(String(b.id)) !== -1; });
  } else {
    var ids = wishlists[currentWishlistList] || [];
    displayBooks = books.filter(function (b) { return ids.indexOf(String(b.id)) !== -1; });
  }
  if (displayBooks.length === 0) {
    listContainer.innerHTML = '<p>No books in this list.</p>';
    return;
  }
  displayBooks.forEach(function (book) {
    var prog = readingProgress[book.id] ? readingProgress[book.id].percent || 0 : 0;
    var card = createBookCardWithProgress(book, prog);
    listContainer.appendChild(card);
  });
}

// Display finished books
function displayFinished() {
  var list = document.getElementById('finished-list');
  if (!list) return;
  list.innerHTML = '';
  var finished = books.filter(function (b) {
    return finishedBooks.indexOf(b.id) !== -1;
  });
  if (finished.length === 0) {
    list.innerHTML = '<p>No finished books yet.</p>';
    return;
  }
  finished.forEach(function (book) {
    var card = createBookCardWithProgress(book, 100);
    list.appendChild(card);
  });
}

// Prompt user to choose a wishlist category when adding a book to the wishlist
function chooseWishlistAndAdd(book) {
  // Build list of names for prompt display
  var names = Object.keys(wishlists);
  var promptMsg = 'Enter list name to add to wishlist';
  if (names.length > 0) {
    promptMsg += ' (existing: ' + names.join(', ') + ')';
  }
  promptMsg += '\nLeave blank to save uncategorized.';
  var listName = window.prompt(promptMsg, '');
  // Mark the book as bookmarked regardless of list assignment
  bookmarks[book.id] = true;
  localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
  // If user provided a name
  if (listName && listName.trim()) {
    listName = listName.trim();
    if (!wishlists[listName]) {
      wishlists[listName] = [];
    }
    // Ensure no duplicates
    if (wishlists[listName].indexOf(String(book.id)) === -1) {
      wishlists[listName].push(String(book.id));
    }
    localStorage.setItem('wishlists', JSON.stringify(wishlists));
  }
}

// Open the wishlist modal to select lists for a given book
function openWishlistModal(book) {
  wishlistModalBook = book;
  // Populate existing lists into the modal
  var optionsDiv = document.getElementById('wishlist-options');
  if (!optionsDiv) return;
  optionsDiv.innerHTML = '';
  // Iterate through existing wishlist lists and create checkboxes
  Object.keys(wishlists).forEach(function (listName) {
    var label = document.createElement('label');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = listName;
    // Preselect if the book is already in this list
    var arr = wishlists[listName] || [];
    cb.checked = arr.indexOf(String(book.id)) !== -1;
    label.appendChild(cb);
    label.appendChild(document.createTextNode(listName));
    optionsDiv.appendChild(label);
  });
  // Clear new list input
  var newInput = document.getElementById('wishlist-new-name');
  if (newInput) newInput.value = '';
  // Show the modal
  var modal = document.getElementById('wishlist-modal');
  if (modal) modal.classList.remove('hidden');
}

// Close the wishlist modal without saving changes
function closeWishlistModal() {
  var modal = document.getElementById('wishlist-modal');
  if (modal) modal.classList.add('hidden');
  wishlistModalBook = null;
}

// Save wishlist selections for the current book
function saveWishlistSelections() {
  if (!wishlistModalBook) return;
  var book = wishlistModalBook;
  var optionsDiv = document.getElementById('wishlist-options');
  if (!optionsDiv) return;
  var selectedLists = [];
  var checkboxes = optionsDiv.querySelectorAll('input[type="checkbox"]');
  checkboxes.forEach(function (cb) {
    if (cb.checked) selectedLists.push(cb.value);
  });
  // Remove the book from lists where it is currently present but not selected
  Object.keys(wishlists).forEach(function (listName) {
    var arr = wishlists[listName];
    if (!arr) return;
    var idx = arr.indexOf(String(book.id));
    if (selectedLists.indexOf(listName) === -1) {
      // Remove from this list
      if (idx !== -1) arr.splice(idx, 1);
    } else {
      // Add to this list if not already there
      if (idx === -1) arr.push(String(book.id));
    }
  });
  // Update bookmarks based on whether book belongs to any list
  if (selectedLists.length > 0) {
    bookmarks[book.id] = true;
  } else {
    delete bookmarks[book.id];
  }
  // Persist
  localStorage.setItem('wishlists', JSON.stringify(wishlists));
  localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
  // Refresh wishlist display
  displayWishlist();
  // Update book page to reflect new state
  openBookPage(book);
  closeWishlistModal();
}

// Add a new wishlist list from the input
function addNewWishlistList() {
  var input = document.getElementById('wishlist-new-name');
  if (!input) return;
  var name = input.value.trim();
  if (!name) return;
  // Avoid duplicates
  if (!wishlists[name]) {
    wishlists[name] = [];
    localStorage.setItem('wishlists', JSON.stringify(wishlists));
  }
  // Add a new option checkbox for the new list
  var optionsDiv = document.getElementById('wishlist-options');
  if (optionsDiv) {
    var label = document.createElement('label');
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = name;
    // Preselect because user likely wants to add to this new list
    cb.checked = true;
    label.appendChild(cb);
    label.appendChild(document.createTextNode(name));
    optionsDiv.appendChild(label);
  }
  // Clear input
  input.value = '';
}

// Get current filter selections
function getFilters() {
  return {
    genre: document.getElementById('filter-genre') ? document.getElementById('filter-genre').value : '',
    trope: document.getElementById('filter-trope') ? document.getElementById('filter-trope').value : '',
    relationship: document.getElementById('filter-relationship')
      ? document.getElementById('filter-relationship').value
      : '',
    mood: document.getElementById('filter-mood') ? document.getElementById('filter-mood').value : '',
    tag: document.getElementById('filter-tag') ? document.getElementById('filter-tag').value : ''
  };
}

// Get multi-select search filters
function getSearchFilters() {
  function getMultiValues(id) {
    var select = document.getElementById(id);
    if (!select) return [];
    return Array.from(select.options)
      .filter(function (opt) {
        return opt.selected && opt.value;
      })
      .map(function (opt) {
        return opt.value;
      });
  }
  return {
    genres: getMultiValues('search-genre'),
    tropes: getMultiValues('search-trope'),
    relationships: getMultiValues('search-relationship'),
    moods: getMultiValues('search-mood'),
    tags: getMultiValues('search-tag'),
    wordCount: (function () {
      var sel = document.getElementById('search-word-count');
      return sel ? sel.value : '';
    })(),
    maturity: (function () {
      var sel = document.getElementById('search-mature');
      return sel ? sel.value : '';
    })()
  };
}

// Show modal with book details
function showModal(book) {
  var modal = document.getElementById('modal');
  if (!modal) return;
  // Remove hidden class so modal becomes visible
  modal.classList.remove('hidden');
  modal.classList.add('show');
  document.getElementById('modal-title').textContent = book.title;
  var authorEl = document.getElementById('modal-author');
  if (authorEl) {
    authorEl.textContent = book.author;
    authorEl.style.cursor = 'pointer';
    authorEl.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent-color');
    authorEl.onclick = function () {
      openAuthorProfile(book.author);
    };
  }
  document.getElementById('modal-price').textContent = '$' + parseFloat(book.price).toFixed(2);
  document.getElementById('modal-description').textContent = book.description;
  // Show average rating and reads
  var avg = averageRating(book.id);
  var reads = readCounts[book.id] || 0;
  var extraInfo = document.createElement('p');
  extraInfo.className = 'rating-info';
  extraInfo.innerHTML =
    '<span style="color: var(--accent-color);">★ ' + (avg ? avg.toFixed(1) : '0.0') + '</span> · ' + reads + ' reads';
  var priceEl = document.getElementById('modal-price');
  if (priceEl && priceEl.parentNode) {
    // Remove existing rating-info if any
    var old = priceEl.parentNode.querySelector('.rating-info');
    if (old) old.remove();
    priceEl.parentNode.insertBefore(extraInfo, priceEl.nextSibling);
  }
  // removed unused modal-preview element.  Previews are loaded via the reading overlay.
  // Populate image slider
  var imgContainer = document.getElementById('modal-images');
  if (imgContainer) {
    imgContainer.innerHTML = '';
    var imgs = book.images && book.images.length ? book.images : [book.image];
    imgs.forEach(function (src, idx) {
      var img = document.createElement('img');
      img.src = src;
      img.alt = book.title;
      img.style.width = '100%';
      img.style.display = idx === 0 ? 'block' : 'none';
      imgContainer.appendChild(img);
    });
    var currentIndex = 0;
    var leftArrow = document.getElementById('image-left');
    var rightArrow = document.getElementById('image-right');
    function showIndex(i) {
      var children = imgContainer.children;
      if (!children.length) return;
      for (var j = 0; j < children.length; j++) {
        children[j].style.display = j === i ? 'block' : 'none';
      }
      currentIndex = i;
    }
    if (leftArrow) {
      leftArrow.onclick = function (e) {
        e.stopPropagation();
        var newIndex = (currentIndex - 1 + imgs.length) % imgs.length;
        showIndex(newIndex);
      };
    }
    if (rightArrow) {
      rightArrow.onclick = function (e) {
        e.stopPropagation();
        var newIndex = (currentIndex + 1) % imgs.length;
        showIndex(newIndex);
      };
    }
  }
  // Set title, author, price, description
  document.getElementById('modal-title').textContent = book.title;
  document.getElementById('modal-author').textContent = book.author;
  document.getElementById('modal-price').textContent = '$' + parseFloat(book.price).toFixed(2);
  document.getElementById('modal-description').textContent = book.description;
  // Rating stars
  var starsDiv = document.getElementById('rating-stars');
  starsDiv.innerHTML = '';
  var currentRating = ratings[book.id] || 0;
  for (var i = 1; i <= 5; i++) {
    (function (i) {
      var star = document.createElement('span');
      star.innerHTML = '\u2605';
      if (i <= currentRating) star.classList.add('filled');
      star.addEventListener('click', function () {
        ratings[book.id] = i;
        localStorage.setItem('ratings', JSON.stringify(ratings));
        recommendBooks();
        displayHomeSections();
        displaySearchResults();
        showModal(book);
      });
      starsDiv.appendChild(star);
    })(i);
  }
  // Display your rating label
  var ratingLabel = document.createElement('span');
  ratingLabel.className = 'your-rating';
  ratingLabel.style.marginLeft = '0.5rem';
  ratingLabel.textContent = 'Your rating: ' + (currentRating || 0) + '/5';
  starsDiv.appendChild(ratingLabel);

  // Setup separate rating control for posting a review.  This gives users a clear place to select a rating
  // specifically for their written review.  Selecting a rating here will also update their overall rating for the book.
  var postRatingDiv = document.getElementById('post-review-rating');
  if (postRatingDiv) {
    postRatingDiv.innerHTML = '';
    var reviewSelected = ratings[book.id] || 0;
    // Render 5 stars for review rating
    for (var i = 1; i <= 5; i++) {
      (function (i) {
        var star = document.createElement('span');
        star.innerHTML = '\u2605';
        if (i <= reviewSelected) star.classList.add('filled');
        star.addEventListener('click', function () {
          reviewSelected = i;
          // Update the appearance of all stars
          var all = postRatingDiv.querySelectorAll('span');
          all.forEach(function (el, idx) {
            if (idx < reviewSelected) el.classList.add('filled');
            else el.classList.remove('filled');
          });
          // Save this rating to the ratings map; this ensures the top stars reflect the selection too
          ratings[book.id] = i;
          localStorage.setItem('ratings', JSON.stringify(ratings));
          // Re-render the main rating stars so the user can see their update immediately
          showModal(book);
        });
        postRatingDiv.appendChild(star);
      })(i);
    }
  }
  // Save/Buy button
  var saveBtn = document.getElementById('save-to-library');
  // Read preview and read full buttons
  var readPreviewBtn = document.getElementById('read-preview-btn');
  var readBookBtn = document.getElementById('read-book-btn');
  // Determine if user has purchased (in library)
  var purchased = library.indexOf(book.id) !== -1;
  if (purchased) {
    // hide preview and buy; show read full button
    if (readPreviewBtn) readPreviewBtn.classList.add('hidden');
    if (saveBtn) saveBtn.classList.add('hidden');
    if (readBookBtn) {
      readBookBtn.classList.remove('hidden');
      readBookBtn.textContent = 'Read Book';
      readBookBtn.onclick = function () {
        openReader(book, true);
      };
    }
  } else {
    // show preview and buy; hide read full button
    if (readPreviewBtn) {
      readPreviewBtn.classList.remove('hidden');
      readPreviewBtn.textContent = 'Read Preview';
      readPreviewBtn.onclick = function () {
        openReader(book, false);
      };
    }
    if (saveBtn) {
      saveBtn.classList.remove('hidden');
      saveBtn.textContent = 'Purchase';
      saveBtn.disabled = false;
      saveBtn.onclick = function () {
        library.push(book.id);
        localStorage.setItem('library', JSON.stringify(library));
        displayLibrary();
        updateAnalytics();
        displayHomeSections();
        recommendBooks();
        displaySearchResults();
        showModal(book);
      };
    }
    if (readBookBtn) readBookBtn.classList.add('hidden');
  }
  // Bookmark button
  var bookmarkBtn = document.getElementById('bookmark-btn');
  if (bookmarks[book.id]) {
    bookmarkBtn.textContent = 'Wishlisted';
    bookmarkBtn.disabled = true;
    bookmarkBtn.onclick = null;
  } else {
    bookmarkBtn.textContent = 'Add to Wishlist';
    bookmarkBtn.disabled = false;
    bookmarkBtn.onclick = function () {
      bookmarks[book.id] = true;
      localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
      bookmarkBtn.textContent = 'Wishlisted';
      bookmarkBtn.disabled = true;
      displayWishlist();
    };
  }
  // Reviews: render existing
  renderReviews(book.id);
  // Submit review
  var submitReviewBtn = document.getElementById('submit-review');
  if (submitReviewBtn) {
    submitReviewBtn.onclick = function () {
      var textArea = document.getElementById('review-input');
      var reviewText = textArea.value.trim();
      if (!reviewText) return;
      // Require user to pick a rating via star control
      var userRating = ratings[book.id] || 0;
      if (userRating === 0) {
        alert('Please select a rating before posting your review.');
        return;
      }
      var user = userProfile.username;
      var avatar = userProfile.avatar || '';
      var rating = userRating;
      if (!reviews[book.id]) reviews[book.id] = [];
      reviews[book.id].push({ user: user, avatar: avatar, rating: rating, comment: reviewText, timestamp: Date.now() });
      localStorage.setItem('reviews', JSON.stringify(reviews));
      textArea.value = '';
      renderReviews(book.id);
      displayHomeSections();
      displaySearchResults();
    };
  }
}

// Open full book detail page
function openBookPage(book) {
  // If the selected book is marked as mature, respect hide settings and verify age
  if (book && book.mature) {
    // If the user has chosen to hide mature content, block access
    var hideFlag = localStorage.getItem('hideMature') === 'true';
    if (hideFlag) {
      alert('This book is marked as mature and is hidden due to your settings.');
      return;
    }
    // Require an age verification prompt once per session
    if (!sessionStorage.getItem('ageVerified')) {
      var ok = confirm('This book contains mature content. Are you at least 18 years old?');
      if (!ok) {
        return;
      }
      sessionStorage.setItem('ageVerified', 'true');
    }
  }
  // Determine the previously active section and save it before opening book
  var currentActive = document.querySelector('main .page.active');
  if (currentActive) {
    lastActivePage = currentActive.id;
  } else {
    lastActivePage = 'home';
  }

  // Record the current book id for back/add actions
  currentBookId = book.id;
  // Hide all pages
  document.querySelectorAll('.page').forEach(function (p) {
    p.classList.remove('active');
  });
  // Activate book-page
  var page = document.getElementById('book-page');
  if (!page) return;
  page.classList.add('active');
  // Remove nav link highlight while viewing book detail
  var navLinksAll = document.querySelectorAll('.nav-link');
  navLinksAll.forEach(function (link) { link.classList.remove('active'); });
  // Set hero images and configure slider arrows
  var heroDiv = document.getElementById('book-hero');
  // Fallback in case of changed ID
  if (!heroDiv) heroDiv = document.getElementById('book-hero-large');
  // Determine images array
  var heroImages = [];
  if (book.images && book.images.length) {
    heroImages = book.images.slice();
  } else if (book.image) {
    heroImages = [book.image];
  }
  var heroIndex = 0;
  function updateHero() {
    if (heroDiv && heroImages.length) {
      heroDiv.style.backgroundImage = 'url(' + heroImages[heroIndex] + ')';
    }
  }
  updateHero();
  // Setup arrow controls if present
  var leftArrow = document.getElementById('book-image-left');
  var rightArrow = document.getElementById('book-image-right');
  // Sliding effect for hero images
  // Helper to slide images with translate animation
    function slideHero(direction) {
      if (!heroDiv || heroImages.length === 0) return;
      // Slide a smaller distance (15%) for smoother, closer transitions
      var outTransform = direction === 'left' ? 'translateX(15%)' : 'translateX(-15%)';
      var inTransform = direction === 'left' ? 'translateX(-15%)' : 'translateX(15%)';
      // Slide current image slightly offscreen
      heroDiv.style.transition = 'transform 0.4s ease';
      heroDiv.style.transform = outTransform;
      setTimeout(function () {
        // Immediately place new image offscreen on opposite side
        heroDiv.style.transition = 'none';
        if (direction === 'left') {
          heroIndex = (heroIndex - 1 + heroImages.length) % heroImages.length;
        } else {
          heroIndex = (heroIndex + 1) % heroImages.length;
        }
        updateHero();
        heroDiv.style.transform = inTransform;
        // Animate new image into view
        setTimeout(function () {
          heroDiv.style.transition = 'transform 0.4s ease';
          heroDiv.style.transform = 'translateX(0)';
        }, 20);
      }, 400);
    }
  if (leftArrow) {
    leftArrow.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      slideHero('left');
    };
  }
  if (rightArrow) {
    rightArrow.onclick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      slideHero('right');
    };
  }
  // Book info
  document.getElementById('book-title').textContent = book.title;
  var authorEl = document.getElementById('book-author');
  if (authorEl) {
    authorEl.textContent = book.author;
    authorEl.style.cursor = 'pointer';
    authorEl.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent-color');
    authorEl.onclick = function () {
      openAuthorProfile(book.author);
    };
  }
  document.getElementById('book-price').textContent = '$' + parseFloat(book.price).toFixed(2);
  // Average rating and reads
  var avg = averageRating(book.id);
  var reads = readCounts[book.id] || 0;
  document.getElementById('book-rating-info').innerHTML =
    '<span style="color: var(--accent-color);">★ ' + (avg ? avg.toFixed(1) : '0.0') + '</span> · ' + reads + ' reads';
  document.getElementById('book-description').textContent = book.description;
  // Build actions: rating stars, preview/read button, purchase, wishlist
  var actionsDiv = document.getElementById('book-actions');
  if (actionsDiv) {
    actionsDiv.innerHTML = '';
    // rating stars with half-star cycling
    var starsDiv = document.createElement('div');
    starsDiv.className = 'stars';
    var currentRating = ratings[book.id] || 0;
    // Helper to render stars based on currentRating
    function renderStars() {
      // Clear any existing stars
      starsDiv.innerHTML = '';
      for (var i = 1; i <= 5; i++) {
        (function (i) {
          var span = document.createElement('span');
          // Use a solid star character for all states; control appearance via classes
          span.textContent = '★';
          // Assign class based on rating state
          if (currentRating >= i) {
            span.classList.add('full');
          } else if (currentRating >= i - 0.5) {
            span.classList.add('half');
          } else {
            span.classList.add('empty');
          }
          // Click handler cycles star between full -> half -> empty
          span.addEventListener('click', function (e) {
            e.preventDefault();
            var newRating;
            if (currentRating >= i) {
              // Currently full at this star, switch to half
              newRating = i - 0.5;
            } else if (currentRating >= i - 0.5) {
              // Currently half, switch to empty (previous full)
              newRating = i - 1;
            } else {
              // Currently empty or lower, set to full
              newRating = i;
            }
            if (newRating < 0) newRating = 0;
            currentRating = newRating;
            // Persist rating
            ratings[book.id] = currentRating;
            localStorage.setItem('ratings', JSON.stringify(ratings));
            // Update user's review rating if they have posted a review
            if (userProfile) {
              var revArr = reviews[book.id] || [];
              var updated = false;
              revArr.forEach(function (r) {
                if (r.user === userProfile.username) {
                  r.rating = currentRating;
                  updated = true;
                }
              });
              if (updated) {
                reviews[book.id] = revArr;
                localStorage.setItem('reviews', JSON.stringify(reviews));
              }
            }
            // Refresh the star display and rating label
            renderStars();
            label.textContent = 'Your rating: ' + (currentRating || 0) + '/5';
            // Update average rating display
            var avgVal = averageRating(book.id);
            var readCt = readCounts[book.id] || 0;
            var infoEl = document.getElementById('book-rating-info');
            if (infoEl) {
              infoEl.innerHTML = '<span style="color: var(--accent-color);">★ ' + (avgVal ? avgVal.toFixed(1) : '0.0') + '</span> · ' + readCt + ' reads';
            }
            // Re-render reviews to reflect updated stars
            renderBookReviews(book.id);
            // Update global displays
            displayHomeSections();
            displaySearchResults();
          });
          starsDiv.appendChild(span);
        })(i);
      }
      // Append the rating label to the end of the stars
      starsDiv.appendChild(label);
    }
    var label = document.createElement('span');
    label.className = 'your-rating';
    label.style.marginLeft = '0.5rem';
    label.textContent = 'Your rating: ' + (currentRating || 0) + '/5';
    renderStars();
    actionsDiv.appendChild(starsDiv);
    // Buttons container
    var buttons = document.createElement('div');
    buttons.style.marginTop = '1rem';
    // Determine if the user has purchased this book. Books may be in the library due to the plus button
    var purchased = purchasedBooks.indexOf(book.id) !== -1;
    if (purchased) {
      // Determine whether to continue or start based on reading progress
      var prog = readingProgress[book.id] || 0;
      var readBtn = document.createElement('button');
      readBtn.textContent = (prog > 0 && prog < 100) ? 'Continue Reading' : 'Start Reading';
      readBtn.onclick = function () {
        openReader(book, true);
      };
      buttons.appendChild(readBtn);
    } else {
      // Show preview and purchase options when not yet purchased
      var previewBtn = document.createElement('button');
      previewBtn.textContent = 'Read Preview';
      previewBtn.onclick = function () {
        openReader(book, false);
      };
      buttons.appendChild(previewBtn);
      var purchaseBtn = document.createElement('button');
      purchaseBtn.textContent = 'Purchase';
      purchaseBtn.onclick = function () {
        // Ensure book is in the library for progress tracking
        if (library.indexOf(book.id) === -1) {
          library.push(book.id);
          localStorage.setItem('library', JSON.stringify(library));
        }
        // Record the book as purchased so reading unlocks full content
        if (purchasedBooks.indexOf(book.id) === -1) {
          purchasedBooks.push(book.id);
          localStorage.setItem('purchasedBooks', JSON.stringify(purchasedBooks));
        }
        displayLibrary();
        updateAnalytics();
        displayHomeSections();
        recommendBooks();
        displaySearchResults();
        // Re-render page after purchase so correct buttons appear
        openBookPage(book);
      };
      buttons.appendChild(purchaseBtn);
    }
    // Wishlist button opens the wishlist modal for selecting lists
    var wishlistBtn = document.createElement('button');
    if (bookmarks[book.id]) {
      wishlistBtn.textContent = 'Edit Wishlist';
    } else {
      wishlistBtn.textContent = 'Add to Wishlist';
    }
    wishlistBtn.onclick = function () {
      openWishlistModal(book);
    };
    buttons.appendChild(wishlistBtn);
    actionsDiv.appendChild(buttons);
  }
  // Populate details section
  var detailsDiv = document.getElementById('book-details');
  if (detailsDiv) {
    detailsDiv.innerHTML = '';
    var list = document.createElement('ul');
    list.style.listStyle = 'none';
    list.style.padding = '0';
    function addDetail(label, value) {
      var li = document.createElement('li');
      li.innerHTML = '<strong>' + label + ':</strong> ' + value;
      list.appendChild(li);
    }
    addDetail('Genre', book.genre || '');
    addDetail('Trope', book.trope || '');
    addDetail('Relationship', book.relationship || '');
    addDetail('Mood', book.mood || '');
    addDetail('Tags', book.tags ? book.tags.join(', ') : '');
    addDetail('Word Count', book.wordCount || '');
    detailsDiv.appendChild(list);
  }
  // Populate reviews section
  renderBookReviews(book.id);
  setupBookReviewForm(book);

  // Update the add-to-library button state based on whether the book is already in your library
  var addBtnEl = document.getElementById('add-to-library-btn');
  if (addBtnEl) {
    if (library.indexOf(book.id) !== -1) {
      addBtnEl.textContent = 'Added';
      addBtnEl.disabled = true;
    } else {
      addBtnEl.textContent = '＋';
      addBtnEl.disabled = false;
    }
  }
  // Tab switching: details vs reviews
  var tabs = document.querySelectorAll('.book-tab');
  tabs.forEach(function (t) {
    t.classList.remove('active');
    t.addEventListener('click', function () {
      tabs.forEach(function (tab) { tab.classList.remove('active'); });
      t.classList.add('active');
      var tabName = t.getAttribute('data-tab');
      var details = document.getElementById('book-details');
      var reviewsSec = document.getElementById('book-reviews-section');
      if (tabName === 'details') {
        details.classList.remove('hidden');
        reviewsSec.classList.add('hidden');
      } else {
        details.classList.add('hidden');
        reviewsSec.classList.remove('hidden');
      }
    });
  });
  // Activate default tab
  document.querySelector('.book-tab[data-tab="details"]').click();
}

// Render reviews on book page
function renderBookReviews(bookId) {
  var listEl = document.getElementById('book-reviews-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  var revs = reviews[bookId] || [];
  if (revs.length === 0) {
    listEl.innerHTML = '<p>No reviews yet.</p>';
    return;
  }
  revs.forEach(function (rev, idx) {
    var wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.alignItems = 'flex-start';
    wrapper.style.marginBottom = '0.5rem';
    var avatarImg = document.createElement('img');
    avatarImg.src = rev.avatar || 'book1.png';
    avatarImg.alt = rev.user;
    avatarImg.style.width = '32px';
    avatarImg.style.height = '32px';
    avatarImg.style.borderRadius = '50%';
    avatarImg.style.objectFit = 'cover';
    wrapper.appendChild(avatarImg);
    var contentDiv = document.createElement('div');
    contentDiv.style.marginLeft = '0.5rem';
    // Build star string supporting half stars
    var fullStars = Math.floor(rev.rating || 0);
    var hasHalf = ((rev.rating || 0) - fullStars) >= 0.5 ? 1 : 0;
    var timeStr = rev.timestamp ? formatTimeAgo(rev.timestamp) : '';
    var html = '';
    // Username and timestamp
    html += '<strong class="review-username" style="cursor:pointer; color: var(--accent-color);">' + rev.user + '</strong>';
    if (timeStr) html += ' · <small>' + timeStr + '</small>';
    // Star rating display using spans
    html += '<br/>';
    for (var si = 0; si < 5; si++) {
      if (si < fullStars) {
        html += '<span class="star full">★</span>';
      } else if (si === fullStars && hasHalf) {
        html += '<span class="star half">★</span>';
      } else {
        html += '<span class="star empty">★</span>';
      }
    }
    // Comment text with tagged usernames highlighted
    var commentHtml = rev.comment.replace(/@([A-Za-z0-9_]+)/g, '<span class="tag">@$1</span>');
    html += '<br/><span>' + commentHtml + '</span>';
    // Attachment image if present
    if (rev.attachment) {
      html += '<br/><img src="' + rev.attachment + '" alt="attachment" style="max-width:200px; border-radius:8px; margin-top:0.3rem;" />';
    }
    // If current user wrote this review, show edit/delete
    if (userProfile && rev.user === userProfile.username) {
      html += '<br/><span class="review-actions" style="font-size:0.8rem;"><a href="#" class="edit-book-review" data-index="' + idx + '">Edit</a> | <a href="#" class="delete-book-review" data-index="' + idx + '">Delete</a></span>';
    }
    contentDiv.innerHTML = html;
    wrapper.appendChild(contentDiv);
    // Interactions: likes and reply
    var interactionsDiv = document.createElement('div');
    interactionsDiv.className = 'review-interactions';
    var likesCount = rev.likes ? rev.likes.length : 0;
    var likedByUser = rev.likes && userProfile && rev.likes.indexOf(userProfile.username) !== -1;
    var heartSpan = document.createElement('span');
    heartSpan.className = 'heart-btn';
    heartSpan.setAttribute('data-index', idx);
    heartSpan.innerHTML = (likedByUser ? '❤️' : '🤍') + ' ' + likesCount;
    interactionsDiv.appendChild(heartSpan);
    var replySpan = document.createElement('span');
    replySpan.className = 'reply-btn';
    replySpan.setAttribute('data-index', idx);
    replySpan.textContent = 'Reply';
    interactionsDiv.appendChild(replySpan);
    contentDiv.appendChild(interactionsDiv);
    // Replies list
    if (rev.replies && rev.replies.length) {
      var repliesDiv = document.createElement('div');
      repliesDiv.className = 'replies';
      rev.replies.forEach(function (rep) {
        var repUser = '<strong style="cursor:pointer; color: var(--accent-color);" class="reply-username">' + rep.user + '</strong>';
        var repTime = rep.timestamp ? ' <small>' + formatTimeAgo(rep.timestamp) + '</small>' : '';
        var repComment = rep.comment.replace(/@([A-Za-z0-9_]+)/g, '<span class="tag">@$1</span>');
        var repHtml = '<div style="margin-top:0.3rem; margin-left:1.5rem;"><span>' + repUser + repTime + '</span><br/><span>' + repComment + '</span>';
        if (rep.attachment) {
          repHtml += '<br/><img src="' + rep.attachment + '" alt="attachment" style="max-width:180px; border-radius:6px; margin-top:0.2rem;" />';
        }
        repHtml += '</div>';
        repliesDiv.innerHTML += repHtml;
      });
      contentDiv.appendChild(repliesDiv);
    }
    listEl.appendChild(wrapper);
    // User profile click for reviews
    var unameEl = contentDiv.querySelector('.review-username');
    if (unameEl) {
      unameEl.onclick = function (e) {
        e.preventDefault();
        openUserProfile(rev.user);
      };
    }
  });
  // Attach edit/delete handlers separately
  listEl.querySelectorAll('.edit-book-review').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      var arr = reviews[bookId] || [];
      if (arr[idx]) {
        var r = arr.splice(idx, 1)[0];
        // store original timestamp for editing
        editingReviewTimestamp = r.timestamp || null;
        reviews[bookId] = arr;
        localStorage.setItem('reviews', JSON.stringify(reviews));
        ratings[bookId] = r.rating;
        localStorage.setItem('ratings', JSON.stringify(ratings));
        var input = document.getElementById('book-review-input');
        if (input) input.value = r.comment;
        // After removing the review entry, re-render rating stars and reviews
        var book = getBookById(bookId);
        // re-render stars in place without switching tabs
        openBookPage(book);
        // Switch to reviews tab after re-render
        setTimeout(function () {
          var reviewsTab = document.querySelector('.book-tab[data-tab="reviews"]');
          if (reviewsTab) reviewsTab.click();
          // Populate the review form with previous rating/comment
          var rateDiv = document.getElementById('book-review-rating');
          if (rateDiv) {
            // Set currentRating to removed review rating
            // This will update the rating UI accordingly
          }
        }, 0);
      }
    });
  });
  listEl.querySelectorAll('.delete-book-review').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      var arr = reviews[bookId] || [];
      if (!isNaN(idx)) {
        arr.splice(idx, 1);
        reviews[bookId] = arr;
        localStorage.setItem('reviews', JSON.stringify(reviews));
        renderBookReviews(bookId);
        displayHomeSections();
        displaySearchResults();
      }
    });
  });
  // Heart/like buttons
  listEl.querySelectorAll('.heart-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      toggleHeart(bookId, idx);
    });
  });
  // Reply buttons
  listEl.querySelectorAll('.reply-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      replyToReview(bookId, idx);
    });
  });
}

// Toggle like/heart status for a top‑level review
function toggleHeartReview(bookId, index) {
  var revs = reviews[bookId] || [];
  var rev = revs[index];
  if (!rev || !userProfile) return;
  if (!rev.likes) rev.likes = [];
  var u = userProfile.username;
  var pos = rev.likes.indexOf(u);
  if (pos === -1) rev.likes.push(u);
  else rev.likes.splice(pos, 1);
  reviews[bookId] = revs;
  localStorage.setItem('reviews', JSON.stringify(reviews));
  renderBookReviews(bookId);
  displayHomeSections();
  displaySearchResults();
}

// Toggle thumbs down/dislike status for a top‑level review
function toggleDislikeReview(bookId, index) {
  var revs = reviews[bookId] || [];
  var rev = revs[index];
  if (!rev || !userProfile) return;
  if (!rev.dislikes) rev.dislikes = [];
  var u = userProfile.username;
  var pos = rev.dislikes.indexOf(u);
  if (pos === -1) rev.dislikes.push(u);
  else rev.dislikes.splice(pos, 1);
  reviews[bookId] = revs;
  localStorage.setItem('reviews', JSON.stringify(reviews));
  renderBookReviews(bookId);
  displayHomeSections();
  displaySearchResults();
}

// Toggle like status for a reply at a given path
function toggleHeartReply(bookId, revIndex, replyPath) {
  var revs = reviews[bookId] || [];
  var rev = revs[revIndex];
  if (!rev || !userProfile) return;
  var ref = rev;
  for (var i = 0; i < replyPath.length; i++) {
    ref = ref.replies[replyPath[i]];
  }
  if (!ref.likes) ref.likes = [];
  var u = userProfile.username;
  var pos = ref.likes.indexOf(u);
  if (pos === -1) ref.likes.push(u);
  else ref.likes.splice(pos, 1);
  localStorage.setItem('reviews', JSON.stringify(reviews));
  renderBookReviews(bookId);
  displayHomeSections();
  displaySearchResults();
}

// Toggle dislike status for a reply at a given path
function toggleDislikeReply(bookId, revIndex, replyPath) {
  var revs = reviews[bookId] || [];
  var rev = revs[revIndex];
  if (!rev || !userProfile) return;
  var ref = rev;
  for (var i = 0; i < replyPath.length; i++) {
    ref = ref.replies[replyPath[i]];
  }
  if (!ref.dislikes) ref.dislikes = [];
  var u = userProfile.username;
  var pos = ref.dislikes.indexOf(u);
  if (pos === -1) ref.dislikes.push(u);
  else ref.dislikes.splice(pos, 1);
  localStorage.setItem('reviews', JSON.stringify(reviews));
  renderBookReviews(bookId);
  displayHomeSections();
  displaySearchResults();
}

// Set reply context for posting a reply via the shared review form.
// replyPath array indicates nested indices within rev.replies.
// username is the name of the person being replied to (used for placeholder).
function setReplyTarget(bookId, reviewIndex, replyPath, username) {
  replyTarget = { bookId: bookId, reviewIndex: reviewIndex, replyPath: replyPath.slice(), replyTo: username };
  editingReplyTarget = null;
  // Update placeholder to indicate reply target
  var input = document.getElementById('book-review-input');
  if (input) input.placeholder = 'Reply to ' + username;
  // Scroll to bottom where the review form is located
  var reviewSection = document.getElementById('book-review-input-section');
  if (reviewSection) reviewSection.scrollIntoView({ behavior: 'smooth' });
}


// Setup review form for book page
function setupBookReviewForm(book) {
  var ratingDiv = document.getElementById('book-review-rating');
  var input = document.getElementById('book-review-input');
  var btn = document.getElementById('book-submit-review');
  if (!ratingDiv || !input || !btn) return;
  // Setup rating stars with half-star toggling
  ratingDiv.innerHTML = '';
  // starStates: 0 empty, 1 half, 2 full
  var starStates = [0, 0, 0, 0, 0];
  var selectedRating = ratings[book.id] || 0;
  // Initialize starStates based on existing rating
  if (selectedRating > 0) {
    var full = Math.floor(selectedRating);
    var half = selectedRating - full >= 0.5 ? 1 : 0;
    for (var j = 0; j < full; j++) starStates[j] = 2;
    if (half) starStates[full] = 1;
  }
  function updateStarDisplay() {
    var spans = ratingDiv.querySelectorAll('span');
    spans.forEach(function (sp, idx) {
      sp.classList.remove('full', 'half', 'empty');
      if (starStates[idx] === 2) sp.classList.add('full');
      else if (starStates[idx] === 1) sp.classList.add('half');
      else sp.classList.add('empty');
    });
  }
  for (var i = 0; i < 5; i++) {
    (function (idx) {
      var sp = document.createElement('span');
      sp.textContent = '\u2605';
      sp.classList.add('star');
      sp.addEventListener('click', function () {
        // When clicking star idx, cycle its state 0->1->2->0 and set preceding to full and following to empty
        // Cycle current star state
        starStates[idx] = (starStates[idx] + 1) % 3;
        // Set states of stars before idx to full
        for (var k = 0; k < idx; k++) {
          starStates[k] = 2;
        }
        // Set stars after idx to empty
        for (var k2 = idx + 1; k2 < 5; k2++) {
          starStates[k2] = 0;
        }
        // Compute selectedRating
        var total = 0;
        starStates.forEach(function (val) {
          if (val === 2) total += 1;
          else if (val === 1) total += 0.5;
        });
        selectedRating = total;
        ratings[book.id] = selectedRating;
        localStorage.setItem('ratings', JSON.stringify(ratings));
        updateStarDisplay();
      });
      ratingDiv.appendChild(sp);
    })(i);
  }
  updateStarDisplay();
  // Post review handler
  btn.onclick = function () {
    var txt = input.value.trim();
    if (!txt) return;
    // For top‑level reviews, require a rating; for replies, rating can be zero
    if (!replyTarget && !editingReplyTarget && selectedRating === 0) {
      alert('Please select a rating before posting your review.');
      return;
    }
    // Handle attachment if present
    var attachInput = document.getElementById('book-review-attachment');
    var attachmentData = null;
    if (attachInput && attachInput.files && attachInput.files[0]) {
      var file = attachInput.files[0];
      if (file.type && file.type.startsWith('image')) {
        var reader = new FileReader();
        reader.onload = function (e) {
          attachmentData = e.target.result;
          saveEntry();
        };
        reader.readAsDataURL(file);
        return;
      }
    }
    saveEntry();
    function saveEntry() {
      // Determine if editing a reply
      if (editingReplyTarget) {
        var t = editingReplyTarget;
        var revArr = reviews[t.bookId] || [];
        var revObj = revArr[t.reviewIndex];
        var ref = revObj;
        for (var i = 0; i < t.replyPath.length; i++) {
          if (i === t.replyPath.length - 1) {
            // update this reply
            var rep = ref.replies[t.replyPath[i]];
            if (rep) {
              rep.comment = txt;
              rep.rating = selectedRating;
              rep.attachment = attachmentData;
              // keep timestamp unchanged via editingReviewTimestamp
              rep.timestamp = editingReviewTimestamp || rep.timestamp;
            }
          } else {
            ref = ref.replies[t.replyPath[i]];
          }
        }
        // clear editing targets
        editingReplyTarget = null;
        editingReviewTimestamp = null;
        replyTarget = null;
      } else if (editingReviewTimestamp !== null) {
        // editing a top‑level review
        if (!reviews[book.id]) reviews[book.id] = [];
        reviews[book.id].push({ user: userProfile.username, avatar: userProfile.avatar || '', rating: selectedRating, comment: txt, timestamp: editingReviewTimestamp, likes: [], dislikes: [], replies: [], attachment: attachmentData });
        editingReviewTimestamp = null;
      } else if (replyTarget) {
        // posting a reply
        var rt = replyTarget;
        var revsArr = reviews[rt.bookId] || [];
        var rev = revsArr[rt.reviewIndex];
        if (!rev) {
          rev = { user: userProfile.username, avatar: userProfile.avatar || '', rating: 0, comment: '', timestamp: Date.now(), likes: [], dislikes: [], replies: [] };
          reviews[rt.bookId][rt.reviewIndex] = rev;
        }
        var target = rev;
        // Navigate to the correct nested replies array
        for (var j = 0; j < rt.replyPath.length; j++) {
          target = target.replies[rt.replyPath[j]];
        }
        if (!target.replies) target.replies = [];
        var newReply = { user: userProfile.username, avatar: userProfile.avatar || '', comment: txt, timestamp: Date.now(), rating: selectedRating, likes: [], dislikes: [], replies: [], attachment: attachmentData };
        // record the user being replied to for arrow indicator
        if (rt.replyTo) newReply.toUser = rt.replyTo;
        target.replies.push(newReply);
        // clear reply target after posting
        replyTarget = null;
      } else {
        // new top‑level review
        if (!reviews[book.id]) reviews[book.id] = [];
        var ts = Date.now();
        reviews[book.id].push({ user: userProfile.username, avatar: userProfile.avatar || '', rating: selectedRating, comment: txt, timestamp: ts, likes: [], dislikes: [], replies: [], attachment: attachmentData });
      }
      // Persist
      localStorage.setItem('reviews', JSON.stringify(reviews));
      input.value = '';
      if (attachInput) attachInput.value = '';
      // Reset placeholder
      input.placeholder = 'Write your review...';
      // Refresh rating persists for new review; not for replies
      renderBookReviews(book.id);
      displayHomeSections();
      displaySearchResults();
    }
  };
}

// Close modal
function closeModal() {
  var modal = document.getElementById('modal');
  if (modal) {
    modal.classList.remove('show');
    modal.classList.add('hidden');
  }
}

// Open reading overlay; full indicates reading entire book
function openReader(book, full) {
  // Show the reader page and hide other main pages and nav
  var readerPage = document.getElementById('reader');
  if (!readerPage) return;
  // Hide nav bar during reading
  var nav = document.getElementById('navbar');
  if (nav) nav.style.display = 'none';
  // Hide all pages
  document.querySelectorAll('.page').forEach(function (p) {
    p.classList.remove('active');
  });
  readerPage.classList.add('active');
  var titleEl = document.getElementById('reader-title');
  var textEl = document.getElementById('reader-text');
  var progressBar = document.getElementById('reader-progress');
  var pageInfo = document.getElementById('page-info');
  var prevBtn = document.getElementById('prev-page');
  var nextBtn = document.getElementById('next-page');
  var endMessage = document.getElementById('preview-end-message');
  var buyBtn = document.getElementById('buy-book-btn');
  // Determine text content (preview or full).  Use preview as fallback.
  var content = full ? (book.fullContent || book.preview) : book.preview;
  // Split content into pages.  Use 180 words per page for demonstration.
  var words = content.split(/\s+/);
  var pageSize = 180;
  var pages = [];
  for (var i = 0; i < words.length; i += pageSize) {
    pages.push(words.slice(i, i + pageSize).join(' '));
  }
  if (pages.length === 0) pages = [''];
  // Set up current reading session
  currentReadingSession = {
    bookId: book.id,
    pages: pages,
    currentPage: readingProgress[book.id] && readingProgress[book.id].pageIndex ? readingProgress[book.id].pageIndex : 0,
    full: full
  };
  // Bound current page within range
  if (currentReadingSession.currentPage >= pages.length) currentReadingSession.currentPage = pages.length - 1;
  // Update UI for a given page index
  function updatePageDisplay() {
    var idx = currentReadingSession.currentPage;
    textEl.textContent = pages[idx];
    // Update progress bar width
    if (progressBar) {
      var pct = ((idx + 1) / pages.length) * 100;
      progressBar.style.width = pct + '%';
    }
    // Update page info text
    if (pageInfo) pageInfo.textContent = 'Page ' + (idx + 1) + ' / ' + pages.length;
    // Hide or show preview end message for preview reading
    if (!full && idx === pages.length - 1) {
      if (endMessage) endMessage.classList.remove('hidden');
    } else {
      if (endMessage) endMessage.classList.add('hidden');
    }
    // Disable prev button on first page
    if (prevBtn) prevBtn.disabled = idx === 0;
    // Disable next button on last page if preview
    if (nextBtn) {
      if (!full && idx === pages.length - 1) nextBtn.disabled = true;
      else nextBtn.disabled = false;
    }
  }
  // Attach navigation handlers
  if (prevBtn) {
    prevBtn.onclick = function () {
      if (currentReadingSession.currentPage > 0) {
        currentReadingSession.currentPage--;
        updatePageDisplay();
      }
    };
  }
  if (nextBtn) {
    nextBtn.onclick = function () {
      if (currentReadingSession.currentPage < pages.length - 1) {
        currentReadingSession.currentPage++;
        updatePageDisplay();
      }
    };
  }
  // Show overlay
  overlay.classList.remove('hidden');
  overlay.classList.add('show');
  // Set title
  if (titleEl) titleEl.textContent = book.title;
  // Initially update display
  updatePageDisplay();
  // Increment read counts
  readCounts[book.id] = (readCounts[book.id] || 0) + 1;
  localStorage.setItem('readCounts', JSON.stringify(readCounts));
  // Setup buy button when preview ends
  if (!full && buyBtn) {
    buyBtn.onclick = function () {
      // purchase book
      if (library.indexOf(book.id) === -1) {
        library.push(book.id);
        localStorage.setItem('library', JSON.stringify(library));
      }
      // close reading overlay and reopen as full
      closeReading();
      // reopen reading reader in full mode starting at beginning
      openReader(book, true);
    };
  }
}

// Exit the reader and save progress
function exitReader() {
  // Save reading progress
  if (currentReadingSession) {
    var bookId = currentReadingSession.bookId;
    var pages = currentReadingSession.pages;
    var idx = currentReadingSession.currentPage;
    var percent = ((idx + 1) / pages.length) * 100;
    readingProgress[bookId] = {
      percent: percent,
      pageIndex: idx
    };
    localStorage.setItem('readingProgress', JSON.stringify(readingProgress));
    if (percent >= 100) {
      if (finishedBooks.indexOf(bookId) === -1) finishedBooks.push(bookId);
      localStorage.setItem('finishedBooks', JSON.stringify(finishedBooks));
    }
    currentReadingSession = null;
  }
  // Hide reader page and restore nav
  var readerPage = document.getElementById('reader');
  if (readerPage) readerPage.classList.remove('active');
  var nav = document.getElementById('navbar');
  if (nav) nav.style.display = '';
  // Navigate to library page
  var navLink = document.querySelector('.nav-link[data-page="library"]');
  if (navLink) navLink.click();
  // Refresh progress displays
  displayLibrary();
  displayWishlist();
  displayFinished();
}

// Open another user's profile page or show a placeholder
function openUserProfile(username) {
  // If this is the current user, simply navigate to the profile tab
  if (username === userProfile.username) {
    var navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(function (l) {
      l.classList.remove('active');
    });
    var profileLink = document.querySelector('.nav-link[data-page="profile"]');
    if (profileLink) profileLink.classList.add('active');
    document.querySelectorAll('.page').forEach(function (p) {
      p.classList.remove('active');
    });
    var prof = document.getElementById('profile');
    if (prof) prof.classList.add('active');
    displayProfile();
  } else {
    // Show user modal with available info
    var userModal = document.getElementById('user-modal');
    var contentDiv = document.getElementById('user-modal-content');
    if (!userModal || !contentDiv) return;
    // Find user in sample users or treat as author/merchant
    var sample = SAMPLE_USERS.find(function (u) {
      return u.username === username;
    });
    var html = '<h2>' + username + '</h2>';
    if (sample) {
      html += '<p><strong>Top Genres:</strong> ' + sample.topGenres.join(', ') + '</p>';
    }
    // Determine if user has published books (author)
    var allBooks = books.concat(JSON.parse(localStorage.getItem('publishedBooks') || '[]'));
    var authored = allBooks.filter(function (b) {
      return b.author === username;
    });
    if (authored.length > 0) {
      html += '<h3>Books by ' + username + '</h3><ul>';
      authored.forEach(function (b) {
        html += '<li>' + b.title + ' (★ ' + (averageRating(b.id) || 0).toFixed(1) + ')</li>';
      });
      html += '</ul>';
    }
    contentDiv.innerHTML = html;
    userModal.classList.remove('hidden');
    userModal.classList.add('show');
  }
}

// Close user profile modal
function closeUserModal() {
  var modal = document.getElementById('user-modal');
  if (modal) {
    modal.classList.remove('show');
    modal.classList.add('hidden');
  }
}

// Open author/merchant profile
function openAuthorProfile(authorName) {
  openUserProfile(authorName);
}

// Render reviews section in modal
function renderReviews(bookId) {
  var list = document.getElementById('reviews-list');
  var textarea = document.getElementById('review-input');
  if (!list || !textarea) return;
  list.innerHTML = '';
  var revs = reviews[bookId] || [];
  if (revs.length === 0) {
    list.innerHTML = '<p>No reviews yet.</p>';
  } else {
    revs.forEach(function (rev, index) {
      var wrapper = document.createElement('div');
      wrapper.className = 'review-item';
      wrapper.style.display = 'flex';
      wrapper.style.alignItems = 'flex-start';
      wrapper.style.marginBottom = '0.5rem';
      // Avatar
      var avatarImg = document.createElement('img');
      avatarImg.src = rev.avatar || 'book1.png';
      avatarImg.alt = rev.user;
      avatarImg.style.width = '32px';
      avatarImg.style.height = '32px';
      avatarImg.style.borderRadius = '50%';
      avatarImg.style.objectFit = 'cover';
      wrapper.appendChild(avatarImg);
      // Content including username, stars, comment, time
      var contentDiv = document.createElement('div');
      contentDiv.style.marginLeft = '0.5rem';
      // Rating stars
      var filled = '★'.repeat(rev.rating || 0);
      var empty = '☆'.repeat(5 - (rev.rating || 0));
      var starsHtml =
        '<span style="color: var(--accent-color); font-size: 1rem;">' + filled + '</span>' +
        '<span style="color: #ccc; font-size: 1rem;">' + empty + '</span>';
      // Time ago string
      var timeStr = rev.timestamp ? formatTimeAgo(rev.timestamp) : '';
      var html = '';
      html += '<strong class="review-username" style="cursor:pointer; color: var(--accent-color);">' + rev.user + '</strong>';
      if (timeStr) html += ' · <small>' + timeStr + '</small>';
      html += '<br/>' + starsHtml + '<br/><span>' + rev.comment + '</span>';
      // If current user wrote this review, show edit/delete actions
      if (userProfile && rev.user === userProfile.username) {
        html += '<br/><span class="review-actions" style="font-size:0.8rem;">' +
          '<a href="#" class="edit-review" data-index="' + index + '">Edit</a> | ' +
          '<a href="#" class="delete-review" data-index="' + index + '">Delete</a>' +
          '</span>';
      }
      contentDiv.innerHTML = html;
      wrapper.appendChild(contentDiv);
      list.appendChild(wrapper);
      // Attach click event to username
      var unameEl = contentDiv.querySelector('.review-username');
      if (unameEl) {
        unameEl.onclick = function (e) {
          e.preventDefault();
          openUserProfile(rev.user);
        };
      }
      // Attach edit/delete events
      var editLink = contentDiv.querySelector('.edit-review');
      if (editLink) {
        editLink.onclick = function (e) {
          e.preventDefault();
          // Remove the review from array so it can be re‑posted
          var arr = reviews[bookId] || [];
          var idx = parseInt(this.getAttribute('data-index'));
          if (!isNaN(idx) && arr[idx]) {
            var r = arr.splice(idx, 1)[0];
            // Save updates
            reviews[bookId] = arr;
            localStorage.setItem('reviews', JSON.stringify(reviews));
            // Set rating for editing and prefill text
            ratings[bookId] = r.rating;
            localStorage.setItem('ratings', JSON.stringify(ratings));
            var textarea = document.getElementById('review-input');
            if (textarea) textarea.value = r.comment;
            // Re-render modal to update rating stars
            showModal(getBookById(bookId));
          }
        };
      }
      var deleteLink = contentDiv.querySelector('.delete-review');
      if (deleteLink) {
        deleteLink.onclick = function (e) {
          e.preventDefault();
          var arr = reviews[bookId] || [];
          var idx = parseInt(this.getAttribute('data-index'));
          if (!isNaN(idx)) {
            arr.splice(idx, 1);
            reviews[bookId] = arr;
            localStorage.setItem('reviews', JSON.stringify(reviews));
            renderReviews(bookId);
            displayHomeSections();
            displaySearchResults();
          }
        };
      }
    });
  }
  // Clear textarea when switching book
  textarea.value = '';
}

// Update analytics chart(s)
function updateAnalytics() {
  // Compute genre counts from library
  var genresCount = {};
  books.forEach(function (book) {
    if (library.indexOf(book.id) !== -1) {
      genresCount[book.genre] = (genresCount[book.genre] || 0) + 1;
    }
  });
  // Display main chart
  var chartCanvas = document.getElementById('genreChart');
  if (chartCanvas) {
    var ctx = chartCanvas.getContext('2d');
    var labels = Object.keys(genresCount);
    var data = Object.values(genresCount);
    if (chartInstance) chartInstance.destroy();
    chartInstance = new Chart(ctx, {
      type: 'pie',
      data: {
        labels: labels,
        datasets: [
          {
            data: data,
            backgroundColor: labels.map(function () {
              return (
                'rgba(' +
                Math.floor(Math.random() * 255) +
                ', ' +
                Math.floor(Math.random() * 200) +
                ', ' +
                Math.floor(Math.random() * 255) +
                ', 0.6)'
              );
            }),
            borderWidth: 1
          }
        ]
      },
      options: {
        plugins: { legend: { position: 'bottom' } }
      }
    });
  }
  // Settings chart
  var settingsCanvas = document.getElementById('settingsChart');
  if (settingsCanvas) {
    var ctx2 = settingsCanvas.getContext('2d');
    var labels2 = Object.keys(genresCount);
    var data2 = Object.values(genresCount);
    if (settingsCanvas.chartInstance) settingsCanvas.chartInstance.destroy();
    settingsCanvas.chartInstance = new Chart(ctx2, {
      type: 'pie',
      data: {
        labels: labels2,
        datasets: [
          {
            data: data2,
            backgroundColor: labels2.map(function () {
              return (
                'rgba(' +
                Math.floor(Math.random() * 255) +
                ', ' +
                Math.floor(Math.random() * 200) +
                ', ' +
                Math.floor(Math.random() * 255) +
                ', 0.6)'
              );
            }),
            borderWidth: 1
          }
        ]
      },
      options: { plugins: { legend: { position: 'bottom' } } }
    });
  }
  // Profile chart
  var profileCanvas = document.getElementById('profileChart');
  if (profileCanvas) {
    var ctx3 = profileCanvas.getContext('2d');
    var labels3 = Object.keys(genresCount);
    var data3 = Object.values(genresCount);
    if (profileCanvas.chartInstance) profileCanvas.chartInstance.destroy();
    profileCanvas.chartInstance = new Chart(ctx3, {
      type: 'pie',
      data: {
        labels: labels3,
        datasets: [
          {
            data: data3,
            backgroundColor: labels3.map(function () {
              return (
                'rgba(' +
                Math.floor(Math.random() * 255) +
                ', ' +
                Math.floor(Math.random() * 200) +
                ', ' +
                Math.floor(Math.random() * 255) +
                ', 0.6)'
              );
            }),
            borderWidth: 1
          }
        ]
      },
      options: { plugins: { legend: { position: 'bottom' } } }
    });
  }
}

// Populate filter dropdowns
function populateFilters() {
  function fillSelect(id, items, allowMultiple) {
    var select = document.getElementById(id);
    if (!select) return;
    // Remove existing options except the first default if not multiple
    while (select.options.length > 1) select.remove(1);
    items.forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item;
      opt.textContent = item;
      select.appendChild(opt);
    });
  }
  // Populate search multi-selects
  fillSelect('search-genre', GENRES);
  fillSelect('search-trope', TROPES);
  fillSelect('search-relationship', RELATIONSHIPS);
  fillSelect('search-mood', MOODS);
  fillSelect('search-tag', TAGS);
  // Populate datalists for publish page
  function fillDatalist(id, items) {
    var list = document.getElementById(id);
    if (!list) return;
    list.innerHTML = '';
    items.forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item;
      list.appendChild(opt);
    });
  }
  fillDatalist('genre-list', GENRES);
  fillDatalist('trope-list', TROPES);
  fillDatalist('relation-list', RELATIONSHIPS);
  fillDatalist('mood-list', MOODS);
}

// Recommend books based on user's library and ratings
function recommendBooks() {
  var section = document.getElementById('home-recommend-section');
  var container = document.getElementById('home-recommend-list');
  if (!section || !container) return;
  container.innerHTML = '';
  // Determine top genres from library
  var counts = {};
  library.forEach(function (id) {
    var book = books.find(function (b) {
      return b.id === id;
    });
    if (book) {
      counts[book.genre] = (counts[book.genre] || 0) + 1;
    }
  });
  var topGenres = Object.keys(counts).sort(function (a, b) {
    return (counts[b] || 0) - (counts[a] || 0);
  });
  // Candidate books not yet in library
  var candidates = books.filter(function (b) {
    return library.indexOf(b.id) === -1;
  });
  // Sort by rating descending
  candidates.sort(function (a, b) {
    return (ratings[b.id] || 0) - (ratings[a.id] || 0);
  });
  // Then by top genre ranking
  candidates.sort(function (a, b) {
    var ai = topGenres.indexOf(a.genre);
    var bi = topGenres.indexOf(b.genre);
    if (ai === -1) ai = topGenres.length;
    if (bi === -1) bi = topGenres.length;
    return ai - bi;
  });
  var recommended = candidates.slice(0, 5);
  if (recommended.length > 0) {
    section.classList.remove('hidden');
    container.innerHTML = '';
    recommended.forEach(function (book) {
      var card = createBookCard(book);
      container.appendChild(card);
    });
  } else {
    section.classList.add('hidden');
  }
}

// Display popular and recommended books on the home page
function displayHomeSections() {
  var popSection = document.getElementById('home-popular-section');
  var recSection = document.getElementById('home-recommend-section');
  if (!popSection) return;
  // Determine if user has enough data for personalization
  var hasAnalytics = library.length > 0 || Object.keys(ratings).length > 0;
  if (hasAnalytics) {
    // Show recommended section
    if (recSection) recSection.classList.remove('hidden');
    recommendBooks();
  } else {
    // Hide recommended if no analytics
    if (recSection) recSection.classList.add('hidden');
  }
  // Populate popular books section (top 8 sorted by reads then rating)
  var list = document.getElementById('home-popular-list');
  if (!list) return;
  // Determine popularity using readCounts and average ratings
  var sorted = books.slice().filter(function (b) {
    return !shouldHideBook(b);
  }).sort(function (a, b) {
    var readsA = readCounts[a.id] || 0;
    var readsB = readCounts[b.id] || 0;
    var avgA = averageRating(a.id);
    var avgB = averageRating(b.id);
    if (readsB !== readsA) return readsB - readsA;
    return avgB - avgA;
  });
  list.innerHTML = '';
  sorted.slice(0, 8).forEach(function (book) {
    var card = createBookCard(book);
    list.appendChild(card);
  });
}

// Load or create user profile
function loadUserProfile() {
  var stored = localStorage.getItem('userProfile');
  if (stored) {
    userProfile = JSON.parse(stored);
  } else {
    var username = prompt('Create your username to get started:', 'Reader');
    if (!username) username = 'Reader';
    userProfile = {
      username: username,
      bio: '',
      joinDate: new Date().toISOString(),
      privacy: 'public'
    };
    localStorage.setItem('userProfile', JSON.stringify(userProfile));
  }
}

// Display profile info
function displayProfile() {
  var infoDiv = document.getElementById('profile-info');
  if (!infoDiv) return;
  var join = new Date(userProfile.joinDate);
  // Compute top genre from library
  var genreCounts = {};
  library.forEach(function (id) {
    var b = books.find(function (x) {
      return x.id === id;
    });
    if (b) genreCounts[b.genre] = (genreCounts[b.genre] || 0) + 1;
  });
  var topGenre = Object.keys(genreCounts).sort(function (a, b) {
    return genreCounts[b] - genreCounts[a];
  })[0];
  infoDiv.innerHTML =
    '<p><strong>Username:</strong> ' + userProfile.username + '</p>' +
    '<p><strong>Joined:</strong> ' + join.toLocaleDateString() + '</p>' +
    '<p><strong>Books in Library:</strong> ' + library.length + '</p>' +
    (topGenre ? '<p><strong>Top Genre:</strong> ' + topGenre + '</p>' : '') +
    '<p><strong>Privacy:</strong> ' + userProfile.privacy + '</p>';
  // Show avatar
  if (userProfile.avatar) {
    var avatarImg = document.createElement('img');
    avatarImg.src = userProfile.avatar;
    avatarImg.alt = userProfile.username;
    avatarImg.style.width = '60px';
    avatarImg.style.height = '60px';
    avatarImg.style.borderRadius = '50%';
    avatarImg.style.objectFit = 'cover';
    infoDiv.insertBefore(avatarImg, infoDiv.firstChild);
  }
  // Render friends and author books
  renderFriends();
  renderAuthorBooks();
  // Analytics privacy note
  var note = document.getElementById('analytics-privacy-note');
  if (note) {
    if (userProfile.privacy === 'private') {
      note.textContent = 'Your reading insights are private and only visible to you.';
    } else if (userProfile.privacy === 'friends') {
      note.textContent = 'Your reading insights are visible to friends.';
    } else {
      note.textContent = 'Your reading insights are public.';
    }
  }
}

// Render friend list
function renderFriends() {
  var listDiv = document.getElementById('friends-list');
  if (!listDiv) return;
  listDiv.innerHTML = '';
  if (friendList.length === 0) {
    listDiv.innerHTML = '<p>You have no friends yet.</p>';
    return;
  }
  friendList.forEach(function (username) {
    var div = document.createElement('div');
    div.className = 'friend';
    var span = document.createElement('span');
    span.textContent = username;
    var btn = document.createElement('button');
    btn.textContent = 'Remove';
    btn.onclick = function () {
      friendList = friendList.filter(function (u) {
        return u !== username;
      });
      localStorage.setItem('friendList', JSON.stringify(friendList));
      renderFriends();
    };
    div.appendChild(span);
    div.appendChild(btn);
    listDiv.appendChild(div);
  });
}

// Render books published by the user
function renderAuthorBooks() {
  var container = document.getElementById('author-books');
  if (!container) return;
  container.innerHTML = '';
  var published = JSON.parse(localStorage.getItem('publishedBooks') || '[]');
  var authored = published.filter(function (b) {
    return b.author === userProfile.username;
  });
  if (authored.length === 0) {
    container.innerHTML = '<p>You have not published any books yet.</p>';
    return;
  }
  authored.forEach(function (book) {
    var card = document.createElement('div');
    card.className = 'author-book-card';
    card.innerHTML =
      '<h4>' + book.title + '</h4>' +
      '<p>Price: $' + parseFloat(book.price).toFixed(2) + '</p>' +
      '<p>Genre: ' + book.genre + '</p>';
    container.appendChild(card);
  });
}

// Create settings page content each time it's opened
function loadSettings() {
  // Dark mode checkbox
  var darkEnabled = localStorage.getItem('darkModeEnabled') === 'true';
  var darkCheckbox = document.getElementById('toggle-dark');
  if (darkCheckbox) darkCheckbox.checked = darkEnabled;
  // Privacy select
  var privacySelect = document.getElementById('privacy-select');
  if (privacySelect) privacySelect.value = userProfile.privacy;
  // Create or ensure analytics canvas in settings
  var container = document.getElementById('settings-analytics');
  if (container && !document.getElementById('settingsChart')) {
    var canvas = document.createElement('canvas');
    canvas.id = 'settingsChart';
    canvas.width = 400;
    canvas.height = 400;
    container.appendChild(canvas);
  }
  // Initialize hide mature checkbox
  var hideToggle = document.getElementById('hide-mature');
  if (hideToggle) {
    hideToggle.checked = localStorage.getItem('hideMature') === 'true';
  }
  updateAnalytics();
}

// Apply dark mode class
function applyDarkMode() {
  var enabled = localStorage.getItem('darkModeEnabled') === 'true';
  var body = document.body;
  if (enabled) {
    body.classList.add('dark-mode');
  } else {
    body.classList.remove('dark-mode');
  }
}

// Set up event listeners after DOM is ready
function setupEventListeners() {
  // Search page events
  var searchQueryInput = document.getElementById('search-query');
  if (searchQueryInput) {
    searchQueryInput.addEventListener('input', function () {
      displaySearchResults();
    });
  }
  ['search-genre', 'search-trope', 'search-relationship', 'search-mood', 'search-tag', 'search-word-count', 'sort-by', 'search-mature'].forEach(
    function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', function () {
          displaySearchResults();
        });
      }
    }
  );
  // Navigation clicks
  var navLinks = document.querySelectorAll('.nav-link');
  navLinks.forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var page = link.getAttribute('data-page');
      // Close any open book page, modal or user modal when navigating to another section
      closeBookPage();
      closeModal();
      closeUserModal();
      // Activate the target page
      document.querySelectorAll('.page').forEach(function (sec) {
        sec.classList.remove('active');
      });
      var target = document.getElementById(page);
      if (target) target.classList.add('active');
      navLinks.forEach(function (l) {
        l.classList.remove('active');
      });
      link.classList.add('active');
      // Trigger page-specific functions
      if (page === 'home') {
        displayHomeSections();
      } else if (page === 'search') {
        displaySearchResults();
      } else if (page === 'settings') {
        loadSettings();
      } else if (page === 'profile') {
        updateAnalytics();
        displayProfile();
      } else if (page === 'library') {
        // When navigating to library page, refresh lists
        displayLibrary();
        displayWishlist();
        displayFinished();
      }
    });
  });
  // Close modal
  var close = document.getElementById('close-modal');
  if (close) close.addEventListener('click', closeModal);

  // Back button on book page
  var backBtn = document.getElementById('back-button');
  if (backBtn) {
    backBtn.addEventListener('click', function (e) {
      e.preventDefault();
      closeBookPage();
    });
  }
  // Plus button to add book to library
  var addBtn = document.getElementById('add-to-library-btn');
  if (addBtn) {
    addBtn.addEventListener('click', function (e) {
      e.preventDefault();
      // If the current book isn't already in library, add and update UI
      if (currentBookId && library.indexOf(currentBookId) === -1) {
        library.push(currentBookId);
        localStorage.setItem('library', JSON.stringify(library));
        displayLibrary();
        updateAnalytics();
        displayHomeSections();
        recommendBooks();
        displaySearchResults();
        // show a message or disable button
        this.textContent = 'Added';
        this.disabled = true;
      }
    });
  }

  // Close reading overlay
  var exitReaderBtn = document.getElementById('exit-reader');
  if (exitReaderBtn) exitReaderBtn.addEventListener('click', exitReader);

  // Close user modal
  var closeUser = document.getElementById('close-user-modal');
  if (closeUser) closeUser.addEventListener('click', closeUserModal);

  // Wishlist modal interactions
  var wlClose = document.getElementById('wishlist-close');
  if (wlClose) wlClose.addEventListener('click', function (e) {
    e.preventDefault();
    closeWishlistModal();
  });
  var wlCancel = document.getElementById('wishlist-cancel');
  if (wlCancel) wlCancel.addEventListener('click', function (e) {
    e.preventDefault();
    closeWishlistModal();
  });
  var wlSave = document.getElementById('wishlist-save');
  if (wlSave) wlSave.addEventListener('click', function (e) {
    e.preventDefault();
    saveWishlistSelections();
  });
  var wlAdd = document.getElementById('wishlist-add-list');
  if (wlAdd) wlAdd.addEventListener('click', function (e) {
    e.preventDefault();
    addNewWishlistList();
  });

  // Library tab toggling
  var libTabs = document.querySelectorAll('.lib-tab');
  libTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      libTabs.forEach(function (t) {
        t.classList.remove('active');
      });
      tab.classList.add('active');
      var type = tab.getAttribute('data-lib');
      var libraryList = document.getElementById('library-list');
      var wishlistList = document.getElementById('wishlist-list');
      var finishedList = document.getElementById('finished-list');
      // Hide all lists first
      if (libraryList) libraryList.classList.add('hidden');
      if (wishlistList) wishlistList.classList.add('hidden');
      if (finishedList) finishedList.classList.add('hidden');
      // Show selected list
      if (type === 'library') {
        if (libraryList) libraryList.classList.remove('hidden');
      } else if (type === 'wishlist') {
        if (wishlistList) wishlistList.classList.remove('hidden');
      } else if (type === 'finished') {
        if (finishedList) finishedList.classList.remove('hidden');
      }
    });
  });
  // Publish form logic
  var priceInput = document.getElementById('pub-price');
  if (priceInput) {
    priceInput.addEventListener('input', function () {
      var price = parseFloat(priceInput.value) || 0;
      var earnings = price * 0.9;
      var earnSpan = document.getElementById('earnings');
      if (earnSpan) earnSpan.textContent = '$' + earnings.toFixed(2);
    });
  }
  var publishForm = document.getElementById('publish-form');
  if (publishForm) {
    publishForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var title = document.getElementById('pub-title').value.trim();
      var author = document.getElementById('pub-author').value.trim();
      var genre = document.getElementById('pub-genre').value.trim();
      var trope = document.getElementById('pub-trope').value.trim();
      var relationship = document.getElementById('pub-relationship').value.trim();
      var mood = document.getElementById('pub-mood').value.trim();
      var tagsRaw = document.getElementById('pub-tags').value.split(',');
      var tags = tagsRaw
        .map(function (t) {
          return t.trim();
        })
        .filter(function (t) {
          return t;
        });
      var price = parseFloat(document.getElementById('pub-price').value);
      var description = document.getElementById('pub-description').value.trim();
      // Get preview text from textarea or file
      var previewText = document.getElementById('pub-preview').value.trim();
      var previewFile = document.getElementById('pub-preview-file').files[0];
      var bookFile = document.getElementById('pub-book-file').files[0];
      var newBook = {
        id: String(Date.now()),
        title: title,
        author: author,
        price: price,
        genre: genre,
        trope: trope,
        relationship: relationship,
        mood: mood,
        tags: tags,
        description: description,
        preview: previewText,
        fullContent: '',
        wordCount: 0,
        image: 'magic_dreamland.png',
        images: ['magic_dreamland.png']
      };
      // Apply mature flag from publish form
      var matureCheckbox = document.getElementById('pub-mature');
      newBook.mature = matureCheckbox ? matureCheckbox.checked : false;
      function finalizePublish() {
        var published = JSON.parse(localStorage.getItem('publishedBooks') || '[]');
        published.push(newBook);
        localStorage.setItem('publishedBooks', JSON.stringify(published));
        loadBooks();
        publishForm.reset();
        document.getElementById('earnings').textContent = '$0.00';
        var success = document.getElementById('publish-success');
        if (success) {
          success.style.display = 'block';
          setTimeout(function () {
            success.style.display = 'none';
          }, 3000);
        }
      }
      // Read preview file if provided
      if (previewFile) {
        var reader = new FileReader();
        reader.onload = function (e2) {
          newBook.preview = e2.target.result;
          if (!bookFile) {
            newBook.wordCount = countWords(newBook.preview);
            finalizePublish();
          }
        };
        reader.readAsText(previewFile);
      }
      // Read full book file if provided
      if (bookFile) {
        var reader2 = new FileReader();
        reader2.onload = function (e3) {
          newBook.fullContent = e3.target.result;
          newBook.wordCount = countWords(newBook.fullContent);
          finalizePublish();
        };
        reader2.readAsText(bookFile);
      }
      if (!previewFile && !bookFile) {
        // compute word count based on preview text length
        newBook.wordCount = countWords(newBook.preview);
        finalizePublish();
      }
    });
  }
  // Dark mode toggle
  var darkToggle = document.getElementById('toggle-dark');
  if (darkToggle) {
    darkToggle.addEventListener('change', function (e) {
      var enabled = e.target.checked;
      localStorage.setItem('darkModeEnabled', enabled);
      applyDarkMode();
    });
  }
  // Privacy change
  var privacySelect = document.getElementById('privacy-select');
  if (privacySelect) {
    privacySelect.addEventListener('change', function (e) {
      userProfile.privacy = e.target.value;
      localStorage.setItem('userProfile', JSON.stringify(userProfile));
      displayProfile();
    });
  }

  // Hide mature toggle
  var hideToggle = document.getElementById('hide-mature');
  if (hideToggle) {
    // Initialize state based on localStorage
    hideToggle.checked = localStorage.getItem('hideMature') === 'true';
    hideToggle.addEventListener('change', function (e) {
      var hide = e.target.checked;
      localStorage.setItem('hideMature', hide);
      // Refresh views to apply the filter
      displayHomeSections();
      displaySearchResults();
      displayLibrary();
      displayWishlist();
      displayFinished();
    });
  }
  // Edit profile
  var editBtn = document.getElementById('edit-profile');
  if (editBtn) {
    editBtn.addEventListener('click', function () {
      var newName = prompt('Enter your new username:', userProfile.username);
      if (newName) {
        userProfile.username = newName;
        localStorage.setItem('userProfile', JSON.stringify(userProfile));
        displayProfile();
      }
    });
  }
  // Search users input for friends
  var searchUsersInput = document.getElementById('search-users');
  if (searchUsersInput) {
    searchUsersInput.addEventListener('input', function (e) {
      var query = e.target.value.toLowerCase();
      var resultsDiv = document.getElementById('user-results');
      resultsDiv.innerHTML = '';
      if (query === '') return;
      SAMPLE_USERS.forEach(function (user) {
        if (
          user.username.toLowerCase().indexOf(query) !== -1 &&
          friendList.indexOf(user.username) === -1 &&
          user.username !== userProfile.username
        ) {
          var item = document.createElement('div');
          item.className = 'user-item';
          var span = document.createElement('span');
          span.textContent = user.username;
          var btn = document.createElement('button');
          btn.textContent = 'Add Friend';
          btn.onclick = function () {
            friendList.push(user.username);
            localStorage.setItem('friendList', JSON.stringify(friendList));
            renderFriends();
            resultsDiv.innerHTML = '';
            searchUsersInput.value = '';
          };
          item.appendChild(span);
          item.appendChild(btn);
          resultsDiv.appendChild(item);
        }
      });
    });
  }
}

// Run init when DOM content is loaded
document.addEventListener('DOMContentLoaded', init);

/*
 * Override the built‑in renderBookReviews function with an enhanced version that
 * supports collapsing replies, nested replies with arrow notation, heart and
 * thumbs‑down interactions on both reviews and replies, and inline reply/edit
 * functionality using the shared review form.  This implementation keeps the
 * review tab active after interactions and avoids leaving the page.
 */
renderBookReviews = function (bookId) {
  var listEl = document.getElementById('book-reviews-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  var revs = reviews[bookId] || [];
  if (revs.length === 0) {
    listEl.innerHTML = '<p>No reviews yet.</p>';
    return;
  }
  // Ensure per‑book state
  if (!reviewRepliesOpen[bookId]) reviewRepliesOpen[bookId] = {};

  // Helper to build star html
  function buildStars(rating) {
    var html = '';
    var full = Math.floor(rating || 0);
    var half = ((rating || 0) - full) >= 0.5 ? 1 : 0;
    for (var i = 0; i < 5; i++) {
      if (i < full) html += '<span class="star full">★</span>';
      else if (i === full && half) html += '<span class="star half">★</span>';
      else html += '<span class="star empty">★</span>';
    }
    return html;
  }

  // Recursive function to render a reply and its nested replies
  function renderReply(replyObj, parentUser, revIndex, replyPath) {
    // ensure arrays exist
    if (!replyObj.likes) replyObj.likes = [];
    if (!replyObj.dislikes) replyObj.dislikes = [];
    if (!replyObj.replies) replyObj.replies = [];
    var user = replyObj.user || '';
    var timeStr = replyObj.timestamp ? formatTimeAgo(replyObj.timestamp) : '';
    var rating = replyObj.rating || 0;
    // Container for reply (includes avatar and content)
    var container = document.createElement('div');
    container.style.marginTop = '0.4rem';
    container.style.marginLeft = '1.5rem';
    // wrapper for avatar + content
    var row = document.createElement('div');
    row.style.display = 'flex';
    row.style.alignItems = 'flex-start';
    // avatar
    var avatarImg = document.createElement('img');
    // Use reply avatar if provided, otherwise fallback to book1.png
    avatarImg.src = replyObj.avatar || 'book1.png';
    avatarImg.alt = user;
    avatarImg.style.width = '26px';
    avatarImg.style.height = '26px';
    avatarImg.style.borderRadius = '50%';
    avatarImg.style.objectFit = 'cover';
    row.appendChild(avatarImg);
    // Content container
    var innerDiv = document.createElement('div');
    innerDiv.style.marginLeft = '0.5rem';
    // Build content HTML
    var inner = '';
    if (parentUser) {
      inner += '<strong class="reply-username">' + user + '</strong>';
      inner += ' → <span class="reply-to">' + parentUser + '</span>';
    } else {
      inner += '<strong class="reply-username">' + user + '</strong>';
    }
    if (timeStr) inner += ' · <small>' + timeStr + '</small>';
    if (rating && rating > 0) inner += '<br/>' + buildStars(rating);
    var commentHtml = replyObj.comment.replace(/@([A-Za-z0-9_]+)/g, '<span class="tag">@$1</span>');
    inner += '<br/><span>' + commentHtml + '</span>';
    if (replyObj.attachment) {
      inner += '<br/><img src="' + replyObj.attachment + '" alt="attachment" style="max-width:180px; border-radius:6px; margin-top:0.2rem;" />';
    }
    // Interaction row
    inner += '<br/><span class="reply-interactions" data-rev-index="' + revIndex + '" data-reply-path="' + replyPath.join('-') + '">';
    var liked = userProfile && replyObj.likes.indexOf(userProfile.username) !== -1;
    var disliked = userProfile && replyObj.dislikes.indexOf(userProfile.username) !== -1;
    inner += '<span class="reply-heart">' + (liked ? '❤️' : '🤍') + ' ' + replyObj.likes.length + '</span>';
    inner += '<span class="reply-thumb">' + (disliked ? '👎🏻' : '👎') + ' ' + replyObj.dislikes.length + '</span>';
    inner += '<span class="reply-btn" style="color: var(--accent-color);">Reply</span>';
    if (userProfile && user === userProfile.username) {
      inner += '<span class="reply-edit" style="font-size:0.8rem; margin-left:0.4rem; color: var(--accent-color);">Edit</span>';
      inner += '<span class="reply-delete" style="font-size:0.8rem; margin-left:0.4rem; color: var(--accent-color);">Delete</span>';
    }
    inner += '</span>';
    innerDiv.innerHTML = inner;
    row.appendChild(innerDiv);
    container.appendChild(row);
    // Render nested replies
    if (replyObj.replies && replyObj.replies.length) {
      replyObj.replies.forEach(function (child, childIdx) {
        var childDiv = renderReply(child, user, revIndex, replyPath.concat([childIdx]));
        container.appendChild(childDiv);
      });
    }
    return container;
  }

  // Build each review
  revs.forEach(function (rev, idx) {
    // Initialize arrays
    if (!rev.likes) rev.likes = [];
    if (!rev.dislikes) rev.dislikes = [];
    if (!rev.replies) rev.replies = [];
    var wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.alignItems = 'flex-start';
    wrapper.style.marginBottom = '0.8rem';
    var avatarImg = document.createElement('img');
    avatarImg.src = rev.avatar || 'book1.png';
    avatarImg.alt = rev.user;
    avatarImg.style.width = '32px';
    avatarImg.style.height = '32px';
    avatarImg.style.borderRadius = '50%';
    avatarImg.style.objectFit = 'cover';
    wrapper.appendChild(avatarImg);
    var contentDiv = document.createElement('div');
    contentDiv.style.marginLeft = '0.6rem';
    // Compose review body
    var bodyHtml = '';
    bodyHtml += '<strong class="review-username">' + rev.user + '</strong>';
    var ts = rev.timestamp ? formatTimeAgo(rev.timestamp) : '';
    if (ts) bodyHtml += ' · <small>' + ts + '</small>';
    bodyHtml += '<br/>' + buildStars(rev.rating || 0);
    var cHtml = rev.comment.replace(/@([A-Za-z0-9_]+)/g, '<span class="tag">@$1</span>');
    bodyHtml += '<br/><span>' + cHtml + '</span>';
    if (rev.attachment) bodyHtml += '<br/><img src="' + rev.attachment + '" alt="attachment" style="max-width:200px; border-radius:8px; margin-top:0.3rem;" />';
    if (userProfile && rev.user === userProfile.username) {
      bodyHtml += '<br/><span class="review-actions" style="font-size:0.8rem;"><a href="#" class="edit-book-review" data-index="' + idx + '">Edit</a> | <a href="#" class="delete-book-review" data-index="' + idx + '">Delete</a></span>';
    }
    contentDiv.innerHTML = bodyHtml;
    wrapper.appendChild(contentDiv);
    // Interaction row for review
    var row = document.createElement('div');
    row.className = 'review-interactions';
    // Heart
    var likedByUser = userProfile && rev.likes.indexOf(userProfile.username) !== -1;
    var heartEl = document.createElement('span');
    heartEl.className = 'review-heart';
    heartEl.setAttribute('data-index', idx);
    heartEl.innerHTML = (likedByUser ? '❤️' : '🤍') + ' ' + rev.likes.length;
    row.appendChild(heartEl);
    // Thumb down
    var disliked = userProfile && rev.dislikes.indexOf(userProfile.username) !== -1;
    var thumbEl = document.createElement('span');
    thumbEl.className = 'review-thumb';
    thumbEl.setAttribute('data-index', idx);
    thumbEl.innerHTML = (disliked ? '👎🏻' : '👎') + ' ' + (rev.dislikes.length || 0);
    row.appendChild(thumbEl);
    // Reply button
    var replyEl = document.createElement('span');
    replyEl.className = 'review-reply';
    replyEl.setAttribute('data-index', idx);
    replyEl.style.color = 'var(--accent-color)';
    replyEl.textContent = 'Reply';
    // Attach direct click handler to set reply target immediately
    replyEl.onclick = (function (revIdx, user) {
      return function (e) {
        e.preventDefault();
        setReplyTarget(bookId, revIdx, [], user);
      };
    })(idx, rev.user);
    row.appendChild(replyEl);
    // Toggle replies link
    if (rev.replies.length > 0) {
      var toggleEl = document.createElement('span');
      toggleEl.className = 'review-toggle-replies';
      toggleEl.setAttribute('data-index', idx);
      toggleEl.style.marginLeft = '0.5rem';
      var isOpen = reviewRepliesOpen[bookId][idx] || false;
      toggleEl.textContent = isOpen ? 'Hide replies' : 'View replies (' + rev.replies.length + ')';
      row.appendChild(toggleEl);
    }
    contentDiv.appendChild(row);
    // Replies container
    var repContainer = document.createElement('div');
    repContainer.className = 'replies-container';
    repContainer.setAttribute('data-index', idx);
    if (reviewRepliesOpen[bookId][idx]) {
      repContainer.style.maxHeight = '220px';
      repContainer.style.overflowY = 'auto';
      rev.replies.forEach(function (rep, rIdx) {
        var replyDiv = renderReply(rep, null, idx, [rIdx]);
        repContainer.appendChild(replyDiv);
      });
    } else {
      repContainer.style.display = 'none';
    }
    contentDiv.appendChild(repContainer);
    listEl.appendChild(wrapper);
  });
  // Attach event handlers after DOM built
  // Username click to profile
  listEl.querySelectorAll('.review-username').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var uname = this.textContent;
      openUserProfile(uname);
    });
  });
  // Edit review
  listEl.querySelectorAll('.edit-book-review').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      var arr = reviews[bookId] || [];
      if (arr[idx]) {
        var r = arr.splice(idx, 1)[0];
        editingReviewTimestamp = r.timestamp || null;
        // Save removed rating for editing; store selectedRating for star states
        ratings[bookId] = r.rating;
        localStorage.setItem('ratings', JSON.stringify(ratings));
        reviews[bookId] = arr;
        localStorage.setItem('reviews', JSON.stringify(reviews));
        var input = document.getElementById('book-review-input');
        if (input) {
          input.value = r.comment;
          input.placeholder = 'Edit your review...';
        }
        replyTarget = null;
        editingReplyTarget = null;
        var book = getBookById(bookId);
        openBookPage(book);
        setTimeout(function () {
          var reviewsTab = document.querySelector('.book-tab[data-tab="reviews"]');
          if (reviewsTab) reviewsTab.click();
        }, 0);
      }
    });
  });
  // Delete review
  listEl.querySelectorAll('.delete-book-review').forEach(function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      var arr = reviews[bookId] || [];
      if (!isNaN(idx)) {
        arr.splice(idx, 1);
        reviews[bookId] = arr;
        localStorage.setItem('reviews', JSON.stringify(reviews));
        renderBookReviews(bookId);
        displayHomeSections();
        displaySearchResults();
      }
    });
  });
  // Heart review
  listEl.querySelectorAll('.review-heart').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      toggleHeartReview(bookId, idx);
    });
  });
  // Thumbs down review
  listEl.querySelectorAll('.review-thumb').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      toggleDislikeReview(bookId, idx);
    });
  });
  // Reply to review
  listEl.querySelectorAll('.review-reply').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      var rev = reviews[bookId][idx];
      var username = rev.user;
      setReplyTarget(bookId, idx, [], username);
    });
  });
  // Toggle replies open/closed
  listEl.querySelectorAll('.review-toggle-replies').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var idx = parseInt(this.getAttribute('data-index'));
      if (!reviewRepliesOpen[bookId]) reviewRepliesOpen[bookId] = {};
      reviewRepliesOpen[bookId][idx] = !reviewRepliesOpen[bookId][idx];
      renderBookReviews(bookId);
    });
  });
  // Handlers for reply interactions
  listEl.querySelectorAll('.reply-interactions').forEach(function (container) {
    var pathStr = container.getAttribute('data-reply-path') || '';
    var revIdx = parseInt(container.getAttribute('data-rev-index'));
    var path = pathStr ? pathStr.split('-').map(function (s) { return parseInt(s); }) : [];
    var heartBtn = container.querySelector('.reply-heart');
    var thumbBtn = container.querySelector('.reply-thumb');
    var replyBtn = container.querySelector('.reply-btn');
    var editBtn = container.querySelector('.reply-edit');
    var deleteBtn = container.querySelector('.reply-delete');
    if (heartBtn) {
      heartBtn.addEventListener('click', function (e) {
        e.preventDefault();
        toggleHeartReply(bookId, revIdx, path);
      });
    }
    if (thumbBtn) {
      thumbBtn.addEventListener('click', function (e) {
        e.preventDefault();
        toggleDislikeReply(bookId, revIdx, path);
      });
    }
    if (replyBtn) {
      replyBtn.addEventListener('click', function (e) {
        e.preventDefault();
        // Determine target username for placeholder
        var ref = reviews[bookId][revIdx];
        for (var i = 0; i < path.length; i++) {
          ref = ref.replies[path[i]];
        }
        var replyUser = ref.user;
        setReplyTarget(bookId, revIdx, path, replyUser);
      });
    }
    if (editBtn) {
      editBtn.addEventListener('click', function (e) {
        e.preventDefault();
        // Retrieve and remove targeted reply; preserve timestamp and rating
        var revObj = reviews[bookId][revIdx];
        var ref = revObj;
        for (var i = 0; i < path.length - 1; i++) {
          ref = ref.replies[path[i]];
        }
        var lastIdx = path[path.length - 1];
        var removed;
        if (path.length === 1) {
          removed = revObj.replies.splice(lastIdx, 1)[0];
        } else {
          removed = ref.replies.splice(lastIdx, 1)[0];
        }
        // Save editing targets
        editingReplyTarget = { bookId: bookId, reviewIndex: revIdx, replyPath: path.slice(0, -1) };
        editingReviewTimestamp = removed.timestamp;
        // Prepopulate input and rating
        var input = document.getElementById('book-review-input');
        if (input) {
          input.value = removed.comment;
          input.placeholder = 'Edit your reply...';
        }
        ratings[bookId] = removed.rating || 0;
        localStorage.setItem('ratings', JSON.stringify(ratings));
        localStorage.setItem('reviews', JSON.stringify(reviews));
        var book = getBookById(bookId);
        openBookPage(book);
        setTimeout(function () {
          var reviewsTab = document.querySelector('.book-tab[data-tab="reviews"]');
          if (reviewsTab) reviewsTab.click();
          // Set reply target placeholder for editing context
          var u = removed.toUser || revObj.user;
          setReplyTarget(bookId, revIdx, editingReplyTarget.replyPath, u);
        }, 0);
      });
    }
    if (deleteBtn) {
      deleteBtn.addEventListener('click', function (e) {
        e.preventDefault();
        var revObj = reviews[bookId][revIdx];
        var ref = revObj;
        for (var i = 0; i < path.length - 1; i++) {
          ref = ref.replies[path[i]];
        }
        var lastIdx = path[path.length - 1];
        if (path.length === 1) {
          revObj.replies.splice(lastIdx, 1);
        } else {
          ref.replies.splice(lastIdx, 1);
        }
        localStorage.setItem('reviews', JSON.stringify(reviews));
        renderBookReviews(bookId);
        displayHomeSections();
        displaySearchResults();
      });
    }
  });
};