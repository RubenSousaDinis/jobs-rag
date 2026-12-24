CREATE TABLE "page_loads" (
	"day" date NOT NULL,
	"path" text NOT NULL,
	"referrer" text NOT NULL,
	"loads" integer NOT NULL,
	CONSTRAINT "page_loads_pkey" PRIMARY KEY("day","path","referrer")
);
