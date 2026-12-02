# Putting The Allocation online (free)

Do this once. It costs nothing and needs no sign-ups apart from GitHub.
After that, the news feed and market prices refresh every hour on their own,
and the site republishes automatically.

## 1. Publish the folder with GitHub Desktop

1. Download **GitHub Desktop** from https://desktop.github.com and sign in with your GitHub account.
2. **File > Add Local Repository…** and choose the `The Allocation` folder.
3. In the box at the bottom left, type `First version` and click **Commit to main**.
4. Click **Publish repository** at the top.
   - Name: `the-allocation` (it becomes part of the web address).
   - **Untick "Keep this code private"**. Free GitHub Pages needs a public repository.
     There are no passwords or keys anywhere in the code.
   - Click **Publish Repository**.

## 2. Turn on GitHub Pages

On github.com, open your repository, then
**Settings > Pages > Build and deployment > Source: GitHub Actions**.

## 3. First run

**Actions** tab > **Update data and deploy** > **Run workflow**.
After a minute or two your site is live at:

`https://YOUR-GITHUB-USERNAME.github.io/the-allocation/`

From then on it refreshes **every hour at 7 minutes past**, by itself.

## Making changes later

Edit the site, then in GitHub Desktop: **Commit to main** > **Push origin**.
The site republishes in about a minute.

## Where the data comes from

| What | Source | Cost |
|---|---|---|
| News headlines | Public RSS feeds from CNBC, ABC News, Motley Fool Australia, CoinDesk, Cointelegraph | Free, no key |
| Indices, shares, gold, silver, AUD/USD | Yahoo Finance public chart data | Free, no key |
| Crypto prices | CoinGecko public API | Free, no key |

The feed shows each publisher's headline and short teaser, names the source, and links
to the full story on their site.

## Good to know

- **These sources are fine for a personal, non-commercial project.** If you ever charge
  customers, switch to news and price data licensed for commercial use first.
- To add or remove a news source, edit the `FEEDS` list near the top of `scripts/update_data.py`.
- GitHub's hourly schedule can start a few minutes late at busy times. That's normal.
- If GitHub ever shows a banner saying the scheduled workflow was paused (it does this after
  60 days with no commits), open the **Actions** tab and click **Enable workflow**.
- If a source is down for an hour, the site simply keeps showing the last data it had.
