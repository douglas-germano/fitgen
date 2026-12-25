// The web app keeps people signed in between visits, like the phone does. Values saved by earlier versions
// (which lasted only while the tab was open) are carried over on the first read.
export const getItemAsync = async (key: string) => {
  const saved = window.localStorage.getItem(key);
  if (saved !== null) return saved;
  const previous = window.sessionStorage.getItem(key);
  if (previous !== null) {
    window.localStorage.setItem(key, previous);
    window.sessionStorage.removeItem(key);
  }
  return previous;
};
export const setItemAsync = async (key: string, value: string) => window.localStorage.setItem(key, value);
export const deleteItemAsync = async (key: string) => {
  window.localStorage.removeItem(key);
  window.sessionStorage.removeItem(key);
};
