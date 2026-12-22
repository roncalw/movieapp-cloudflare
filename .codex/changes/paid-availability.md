# US rentals and purchases in Favorites

The phone receives separate subscription, ad-supported and paid flags in each card.
A movie can have more than one offer. Favorites shows the bag and includes the movie
under Rent or Buy only when the paid flag is true and both other flags are false.
Show All includes unknown and unavailable titles. The Direct Subscriptions filter
still includes ad-supported titles. Older app versions keep receiving the combined
subscription-or-ads field. These flags say nothing about theater showtimes.

## Workload estimate

The December 18 production run used 8,355 discovery pages and selected 90,023
subscription titles for individual checks. The estimate assumes one request per
selected title before retries. A US Discover sample used the refresh date range
starting January 1, 1874 and split windows above 500 pages. The combined rent|buy
query reported 108,220 results, 5,419 pages plus 17 split requests. The separate
rent and buy queries would take 10,591 requests including splits. Counts come
from page metadata. Actual unique titles and elapsed time require a full run.

| Per refresh | Before | After (estimate) |
| --- | ---: | ---: |
| TMDB calls before retries | 98,378 | 103,814 |
| Individual paid-title calls | 0 | 0 |
| Extra discovery queue messages | 0 | 109 |
| Paid rows inserted and eventually deleted | 0 | 216,440 |
| Extra page checkpoints | 0 | about 5,436 |

At 8 to 9 runs per month, about 1.78 to 2.00 million additional D1 row
writes cost about $1.78 to $2.00 if entirely above the included allowance,
or zero if fully included. This is a steady-state estimate. The first run
has no obsolete paid list to delete. Index maintenance, retries, extra reads,
storage, Worker CPU, and external service charges are outside that estimate.
About 3,000 extra queue operations per month before retries cost under one cent
at overage rates. See [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
and [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/).

## Release order

1. Between provider runs, apply migration 0038 to the target database before
   deploying the Worker. The migration creates two empty tables.
2. Deploy the Worker and complete a provider refresh and apply. Paid discovery
   writes movie IDs under the run ID. The first list must contain at least
   90,000 movies. Later lists cannot drop more than 10 percent. Only a successful
   apply publishes the new list alongside subscriptions and ads.
3. Check us_paid_snapshot against the completed run and verify the three flags
   in the batch API. Until publication the paid field is null. Check the provider
   cache warm, actual D1 usage and elapsed time before releasing the mobile app.
4. Check both simulator builds with existing saved lists. Older cards missing the
   flags refresh on the next visit. Switching filters makes no provider requests.
