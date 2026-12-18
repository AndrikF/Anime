const svc = require('../core/services/animeflv.service');

(async () => {
  try {
    console.log('Testing AnimeFLV search...');
    const searchRes = await svc.searchAnime('Solo Leveling');
    console.log('Search success:', searchRes.success, 'Results count:', searchRes.data.results.length);
    if (searchRes.data.results.length > 0) {
      console.log('First result:', searchRes.data.results[0]);
      console.log('Testing getAnimeInfo...');
      const infoRes = await svc.getAnimeInfo(searchRes.data.results[0].url);
      console.log('Info success:', infoRes.success, 'Title:', infoRes.data.title, 'Episodes count:', infoRes.data.episodes.length);
      
      if (infoRes.data.episodes.length > 0) {
        console.log('Testing getEpisodeLinks...');
        const epLinks = await svc.getEpisodeLinks(infoRes.data.episodes[0].url, true);
        console.log('Episode success:', epLinks.success, 'Servers:', Object.keys(epLinks.data.servers || {}));
      }
    }
  } catch (err) {
    console.error('Test failed with error:', err);
  } finally {
    const browser = await svc.getPuppeteerBrowser().catch(() => null);
    if (browser) {
      console.log('Closing browser...');
      await browser.close();
    }
    process.exit(0);
  }
})();
