# Open Thought Hub

One read-only MCP server for everyone who publishes their thought with [Open Thought](https://github.com/GYact/open-thought). Add it once, and your AI can find people's published positions, compare them on a topic, and quote each one from its source, with the objections raised against it and the author's replies.

[Open Thought](https://github.com/GYact/open-thought) で思想を公開している人を、1 本の MCP でまとめて引けるようにするハブです。一度足せば、AI がテーマごとに人の立場を探し、並べて比べ、出典と反論・応答つきで引用します。

## Use

```sh
claude mcp add --transport http open-thought https://openthought.gyact-tech.com/mcp
```

| Tool | What it does |
|---|---|
| `list_people` | Everyone registered, with claim counts and links. |
| `search_claims` | Search claims across people. Every result names whose claim it is. |
| `compare_positions` | Each person's best-matching claims on a topic, side by side, with objections and replies. |
| `get_claim` | One person's claim with its verbatim source and history. |

## Join

1. Publish your thought with the [template](https://github.com/GYact/open-thought) (or any site that follows the [spec](https://github.com/GYact/open-thought/tree/main/spec)).
2. Add your `/.well-known/open-thought.json` to [`sites.json`](sites.json) by pull request.

The hub reads each site at most once an hour. Your `thought.json` must be on the same host as your well-known file and declare `openThought: "1.x"`. Sites that do not parse are skipped, not guessed.

## What gets listed

A site is added only after the maintainer reads it and merges the pull request. A site is removed when:

- its claims are not the site owner's own (someone else's thought, impersonation, or the template example left as is);
- it attacks or exposes a specific private person, or calls for violence or discrimination;
- it no longer parses or is unreachable for a long time;
- its owner asks.

Each claim belongs to its author. Listing a site does not mean GYact agrees with it. To ask for a removal or a correction, [open an issue](https://github.com/GYact/open-thought-hub/issues).

掲載は管理者が中身を読んでからマージしたものだけです。本人のものでない命題・特定の個人への攻撃や晒し・暴力や差別の扇動・読めない状態が続くサイト・本人の希望は外します。各命題は書いた本人のもので、掲載は GYact がその主張を支持することを意味しません。削除や訂正の依頼は [Issue](https://github.com/GYact/open-thought-hub/issues) へ。

## License

MIT. The claims belong to their authors under the licenses they publish.
