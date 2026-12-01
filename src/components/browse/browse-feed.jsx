"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Sparkles,
  Play,
  Bookmark,
  TrendingUp,
  Headphones,
  BookOpen,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { TopHeader } from "@/components/layout/top-header";
import { NavigationRail } from "@/components/layout/navigation-rail";
import { BottomNav } from "@/components/layout/bottom-nav";
import { AudiobookCard } from "@/components/cards/audiobook-card";
import { InspectorPlayer } from "@/components/audio/inspector-player";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAudio } from "@/context/audio-context";
import { HouseAdBanner } from "@/components/browse/house-ad-banner";

export function BrowseFeed({ initialCategories = [], initialAudiobooks = [], userPreferences = null }) {
  const audio = useAudio();
  const [selectedCategory, setSelectedCategory] = useState("Everything");
  const hasOnboarding = Boolean(userPreferences?.onboarding_completed);
  const [onlyPreferredLanguages, setOnlyPreferredLanguages] = useState(hasOnboarding);
  
  // Score books against the user's onboarding taste profile
  const scoreBookForUser = useCallback((book) => {
    if (!userPreferences) return 0;
    let score = 0;
    const prefLangs = userPreferences.preferred_languages || [];
    const prefCatIds = userPreferences.preferred_category_ids || [];
    const interests = (userPreferences.listening_interests || []).map((i) => i.toLowerCase());
    const contentPref = userPreferences.content_preference || "both";

    if (prefLangs.includes(book.language)) score += 4;
    if (book.categoryId && prefCatIds.includes(book.categoryId)) score += 4;

    const tagText = `${(book.tags || []).join(" ")} ${book.categorySlug || ""} ${book.category || ""}`.toLowerCase();
    for (const interest of interests) {
      if (tagText.includes(interest) || (interest === "self-development" && book.categorySlug === "e-learning") || (interest === "science" && book.categorySlug === "dystopian-sci-fi")) {
        score += 1.5;
      }
    }

    if (contentPref === "podcasts" && book.categorySlug === "podcasts") score += 2;
    if (contentPref === "audiobooks" && book.categorySlug !== "podcasts") score += 1.5;

    return score;
  }, [userPreferences]);

  // Personalized ranking of catalog
  const personalizedBooks = hasOnboarding
    ? [...initialAudiobooks].sort((a, b) => scoreBookForUser(b) - scoreBookForUser(a) || b.reviewsCount - a.reviewsCount)
    : initialAudiobooks;

  // Default selected book is the currently playing global book (if any), else top personalized pick or featured book
  const defaultBook = (hasOnboarding ? personalizedBooks[0] : initialAudiobooks.find((b) => b.isFeatured)) || initialAudiobooks[0] || null;
  const [userSelectedBook, setUserSelectedBook] = useState(null);
  const selectedBook = userSelectedBook || audio?.activeBook || defaultBook;
  const setSelectedBook = (b) => {
    setUserSelectedBook(b);
    if (b && audio && audio.activeBook?.id !== b.id) {
      audio.selectBook(b, false);
    }
  };

  // Filter books based on active category and optional language preference toggle
  const prefLangs = userPreferences?.preferred_languages || [];
  const filteredBooks = initialAudiobooks.filter((b) => {
    const matchesCategory =
      selectedCategory === "Everything" ||
      b.category?.toLowerCase() === selectedCategory.toLowerCase() ||
      b.categorySlug?.toLowerCase() === selectedCategory.toLowerCase();
    const matchesLanguage =
      !onlyPreferredLanguages || prefLangs.length === 0 || prefLangs.includes(b.language);
    return matchesCategory && matchesLanguage;
  });

  const featuredBook = (hasOnboarding ? personalizedBooks[0] : initialAudiobooks.find((b) => b.isFeatured)) || initialAudiobooks[0] || null;

  // Put user's favorite categories first in the pill strip when onboarded
  const sortedCategories = hasOnboarding && userPreferences?.preferred_category_ids?.length
    ? [...initialCategories].sort((a, b) => {
        const aFav = userPreferences.preferred_category_ids.includes(a.id) ? 1 : 0;
        const bFav = userPreferences.preferred_category_ids.includes(b.id) ? 1 : 0;
        return bFav - aFav;
      })
    : initialCategories;

  // Active category names for pill strip
  const categoryPills = ["Everything", ...sortedCategories.map((c) => c.name)];

  const pillContainerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScrollability = useCallback(() => {
    const el = pillContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = pillContainerRef.current;
    if (!el) return;

    checkScrollability();

    window.addEventListener("resize", checkScrollability);

    // Mouse wheel: automatically translate vertical mouse wheel into smooth horizontal scroll
    const onWheel = (e) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const atStart = el.scrollLeft <= 2;
      const atEnd = Math.ceil(el.scrollLeft + el.clientWidth) >= el.scrollWidth - 2;

      // Only intercept if we have horizontal scrollable room in the wheel direction
      if ((e.deltaY > 0 && !atEnd) || (e.deltaY < 0 && !atStart)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        checkScrollability();
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      window.removeEventListener("resize", checkScrollability);
      el.removeEventListener("wheel", onWheel);
    };
  }, [checkScrollability, categoryPills.length]);

  const handleScroll = (direction) => {
    const el = pillContainerRef.current;
    if (!el) return;
    const scrollDistance = 280;
    el.scrollBy({
      left: direction === "left" ? -scrollDistance : scrollDistance,
      behavior: "smooth",
    });
  };

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans">
      {/* 1. Top Fixed Navigation Header */}
      <TopHeader />

      {/* 2. Left Fixed Navigation Rail (Desktop) */}
      <NavigationRail />

      {/* 3. Main Page Shell with 3-tier Desktop Layout */}
      <div className="md:pl-20 min-h-screen pt-16 flex flex-col">
        <div className="flex flex-col lg:flex-row flex-1">
          {/* Main Browse Canvas */}
          <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-y-auto">
            {/* Category Pill Strip — Hardware Carousel */}
            <section className="mb-6">
              <div className="flex items-center gap-2">
                {/* Left Hardware Button */}
                <button
                  type="button"
                  onClick={() => handleScroll("left")}
                  disabled={!canScrollLeft}
                  aria-label="Scroll categories left"
                  className={`w-8 h-8 rounded-lg border-[1.5px] border-ink transition-all shrink-0 flex items-center justify-center ${
                    canScrollLeft
                      ? "bg-card text-foreground shadow-hard-xs hover:bg-terracotta hover:text-white hover:-translate-x-0.5 hover:-translate-y-0.5 cursor-pointer active:translate-x-0 active:translate-y-0 active:shadow-none"
                      : "opacity-30 border-ink/20 bg-muted/30 text-muted-foreground/40 cursor-not-allowed"
                  }`}
                >
                  <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                </button>

                {/* Scrollable Container with Edge Masking */}
                <div
                  ref={pillContainerRef}
                  onScroll={checkScrollability}
                  className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none scroll-smooth flex-1"
                >
                  {categoryPills.map((cat) => {
                    const isActive = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-4 py-2 font-sans text-xs font-bold uppercase tracking-wider rounded-lg border-[1.5px] border-ink transition-all duration-150 ease-out shrink-0 cursor-pointer active:translate-x-0.5 active:translate-y-0.5 active:shadow-none ${
                          isActive
                            ? "bg-terracotta text-white shadow-hard-xs hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-sm"
                            : "bg-card text-foreground hover:bg-muted shadow-hard-xs hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-sm"
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                {/* Right Hardware Button */}
                <button
                  type="button"
                  onClick={() => handleScroll("right")}
                  disabled={!canScrollRight}
                  aria-label="Scroll categories right"
                  className={`w-8 h-8 rounded-lg border-[1.5px] border-ink transition-all shrink-0 flex items-center justify-center ${
                    canScrollRight
                      ? "bg-card text-foreground shadow-hard-xs hover:bg-terracotta hover:text-white hover:-translate-x-0.5 hover:-translate-y-0.5 cursor-pointer active:translate-x-0 active:translate-y-0 active:shadow-none"
                      : "opacity-30 border-ink/20 bg-muted/30 text-muted-foreground/40 cursor-not-allowed"
                  }`}
                >
                  <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            </section>

            {/* 1. RECOMMENDED FOR YOU (First section after onboarding!) */}
            {filteredBooks.length > 0 && (
              <section className="mb-10">
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4 border-b-[1.5px] border-ink pb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-5 text-terracotta" />
                    <h3 className="font-heading text-base md:text-lg font-bold tracking-tight text-foreground uppercase">
                      {hasOnboarding && selectedCategory === "Everything"
                        ? userPreferences?.listening_time === "night"
                          ? "Recommended For Your Night"
                          : userPreferences?.listening_time === "morning"
                          ? "Recommended For Your Morning"
                          : "Recommended For You"
                        : selectedCategory === "Everything"
                        ? "Recommended For You"
                        : `${selectedCategory} Picks`}
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    {hasOnboarding && prefLangs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOnlyPreferredLanguages((v) => !v)}
                        className="px-2.5 py-0.5 rounded-md border border-ink bg-canary/50 hover:bg-canary font-mono text-[10px] font-bold uppercase cursor-pointer transition-colors"
                      >
                        {onlyPreferredLanguages ? `My Languages (${prefLangs.join(", ")})` : "All Languages"}
                      </button>
                    )}
                    {hasOnboarding && (
                      <Link href="/onboarding" className="font-mono text-xs text-terracotta hover:underline tracking-wider">
                        Edit Taste
                      </Link>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 gap-4">
                  {(hasOnboarding && selectedCategory === "Everything"
                    ? personalizedBooks.filter((b) => !onlyPreferredLanguages || prefLangs.length === 0 || prefLangs.includes(b.language)).slice(0, 4)
                    : filteredBooks.slice(0, 4)
                  ).map((book) => (
                    <AudiobookCard
                      key={book.id}
                      book={book}
                      isSelected={selectedBook?.id === book.id}
                      onSelect={(b) => setSelectedBook(b)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 2. EDITOR'S CHOICE (Spotlight Banner) */}
            {featuredBook && (
              <section className="mb-10">
                <div className="border-[1.5px] border-ink bg-card p-5 md:p-6 rounded-xl shadow-hard-md hover:shadow-hard-lg transition-all duration-200 flex flex-col md:flex-row gap-6 items-center">
                  <div className="w-32 md:w-44 aspect-[2/3] relative bg-muted border-[1.5px] border-ink rounded-lg overflow-hidden shadow-hard-xs hover:-translate-x-0.5 hover:-translate-y-1 hover:shadow-hard-sm transition-all duration-200 shrink-0">
                    <Image
                      src={featuredBook.coverUrl}
                      alt={featuredBook.title}
                      fill
                      priority
                      sizes="(max-width: 768px) 128px, 176px"
                      className="object-cover"
                    />
                    <div className="absolute top-2 left-2">
                      <Badge variant="secondary">EDITOR&apos;S CHOICE</Badge>
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col items-start justify-center">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="font-mono text-xs uppercase tracking-wider text-terracotta font-bold">
                        Editor&apos;s Choice Spotlight
                      </span>
                      <span className="text-muted-foreground">•</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {featuredBook.duration}
                      </span>
                    </div>

                    <h2 className="font-heading text-xl md:text-3xl font-bold tracking-tight text-foreground">
                      {featuredBook.title}
                      {featuredBook.titleBengali && (
                        <span className="ml-2 text-base md:text-xl font-normal text-muted-foreground font-bengali">
                          ({featuredBook.titleBengali})
                        </span>
                      )}
                    </h2>

                    <p className="font-mono text-xs md:text-sm text-muted-foreground mt-1">
                      Written by{" "}
                      <span className="text-foreground font-semibold">
                        {featuredBook.author}
                      </span>{" "}
                      | Narrated by{" "}
                      <span className="text-foreground font-semibold">
                        {featuredBook.narrator}
                      </span>
                    </p>

                    <p className="font-mono text-xs leading-relaxed text-muted-foreground mt-3 max-w-xl line-clamp-3">
                      {featuredBook.synopsis}
                    </p>

                    <div className="flex items-center gap-3 mt-4 pt-2">
                      <Button
                        onClick={() => {
                          setSelectedBook(featuredBook);
                          audio?.selectBook(featuredBook, true);
                        }}
                        variant="primary"
                        size="default"
                        className="gap-2 cursor-pointer"
                      >
                        <Play className="size-4 fill-white" />
                        <span>Start Chapter 1</span>
                      </Button>

                      <Button
                        onClick={() => setSelectedBook(featuredBook)}
                        variant="outline"
                        size="default"
                        className="gap-2 cursor-pointer"
                      >
                        <Bookmark className="size-4" />
                        <span>Add to Shelf</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Empty State if filter returns no books */}
            {filteredBooks.length === 0 ? (
              <div className="border-[1.5px] border-ink bg-card p-8 text-center shadow-hard-xs my-8 rounded-xl">
                <BookOpen className="size-10 text-muted-foreground mx-auto mb-3" />
                <h3 className="font-heading text-lg font-bold text-foreground mb-1">
                  No Audiobooks Found
                </h3>
                <p className="font-mono text-xs text-muted-foreground mb-4">
                  There are currently no audiobooks published in &quot;{selectedCategory}&quot;.
                </p>
                <Button
                  onClick={() => setSelectedCategory("Everything")}
                  variant="outline"
                  size="sm"
                  className="cursor-pointer"
                >
                  View All Audiobooks
                </Button>
              </div>
            ) : (
              <>
                {/* 3. TRENDING IN BANGLADESH */}
                <section className="mb-10">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4 border-b-[1.5px] border-ink pb-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="size-5 text-terracotta" />
                      <h3 className="font-heading text-base md:text-lg font-bold tracking-tight text-foreground uppercase">
                        Trending in Bangladesh
                      </h3>
                    </div>
                    <Link href="/audiobooks" className="font-mono text-xs text-terracotta hover:underline tracking-wider">
                      Browse All {initialAudiobooks.length} Titles →
                    </Link>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 gap-4">
                    {filteredBooks.slice(0, 8).map((book) => (
                      <AudiobookCard
                        key={book.id}
                        book={book}
                        isSelected={selectedBook?.id === book.id}
                        onSelect={(b) => setSelectedBook(b)}
                      />
                    ))}
                  </div>
                </section>

                {/* AI Story Discovery Banner */}
                <section className="mb-10">
                  <div className="border-[1.5px] border-ink bg-canary p-5 md:p-6 rounded-xl shadow-hard-md hover:shadow-hard-lg transition-all duration-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="size-10 bg-terracotta text-white flex items-center justify-center border-[1.5px] border-ink rounded-lg shadow-hard-xs shrink-0 mt-0.5">
                        <Sparkles className="size-5 fill-white" />
                      </div>
                      <div>
                        <h4 className="font-heading text-base md:text-lg font-bold text-ink">
                          Can’t decide what to listen to?
                        </h4>
                        <p className="font-mono text-xs text-ink-muted mt-0.5">
                          Tell our AI Story Finder in plain Bangla or Banglish:{" "}
                          <span className="font-semibold underline">
                            “amar voyer golpo shunte mon chacche”
                          </span>
                        </p>
                      </div>
                    </div>

                    <Link
                      href="/story-finder"
                      className="w-full sm:w-auto px-5 py-2.5 bg-terracotta text-white font-sans text-xs font-bold uppercase tracking-wider border-[1.5px] border-ink rounded-lg shadow-hard-xs hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-sm active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all duration-150 text-center shrink-0"
                    >
                      Try Story Finder
                    </Link>
                  </div>
                </section>

                {/* Free-Tier House Ad Banner (REQ-32) */}
                <HouseAdBanner plan={audio?.tierCapabilities?.plan || "free"} />

                {/* Recommended / Explore More Grid */}
                {filteredBooks.length > 8 && (
                  <section className="mb-10">
                    <div className="flex items-baseline justify-between mb-4 border-b-[1.5px] border-ink pb-2">
                      <div className="flex items-center gap-2">
                        <Headphones className="size-5 text-terracotta" />
                        <h3 className="font-heading text-base md:text-lg font-bold tracking-tight text-foreground uppercase">
                          {hasOnboarding ? "More Recommendations" : "Recommended For You"}
                        </h3>
                      </div>
                      {hasOnboarding ? (
                        <Link href="/onboarding" className="font-mono text-xs text-terracotta hover:underline tracking-wider">
                          Edit Taste Profile
                        </Link>
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground tracking-wider">
                          curated selection
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 gap-4">
                      {filteredBooks.slice(8, 20).map((book) => (
                        <AudiobookCard
                          key={book.id}
                          book={book}
                          isSelected={selectedBook?.id === book.id}
                          onSelect={(b) => setSelectedBook(b)}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </main>

          {/* Right-Side Persistent Inspector Player (Desktop Viewports) */}
          <InspectorPlayer book={selectedBook} />
        </div>
      </div>

      {/* 4. Bottom Mobile Navigation Bar */}
      <BottomNav />
    </div>
  );
}
