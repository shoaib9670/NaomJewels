const KEY = "emay_recently_viewed";
const MAX = 12;

export const getRecentlyViewed = () => {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export const addRecentlyViewed = (id) => {
  const ids = [id, ...getRecentlyViewed().filter((x) => x !== id)].slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(ids));
};
