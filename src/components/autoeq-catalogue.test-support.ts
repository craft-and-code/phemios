/** Synthetic responses from Aède's own catalogue IPC contract, not an external API. */
export const catalogueReply = (name = "Studio example") =>
  JSON.stringify({
    version: 1,
    catalogue: {
      revision: "a".repeat(40),
      query: "example",
      offset: 0,
      page_size: 50,
      total: 1,
      cached: true,
      records: [
        {
          id: 0,
          name,
          measurement: "Example lab on reference rig",
          provider: "Example lab",
          source_url: "https://example.invalid/data",
          target: null,
        },
      ],
    },
  });
