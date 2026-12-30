const originalQuestionCache = new Map();
const practiceRoundCache = new Map();
let practiceRequest = 0;
let practiceLoading = null;
function startOriginalRound() { navigate("practice"); }
function renderOriginalLibrary() { navigate("practice", false); }
function renderPracticeLoading() { navigate("practice", false); }
