/** Now and each hour. A failure is logged and tried again the next hour. */
export function hourly(what: string, run: () => void): void {
  const attempt = () => {
    try {
      run();
    } catch (error) {
      console.error(`could not ${what}`, error);
    }
  };
  attempt();
  setInterval(attempt, 3_600_000);
}
